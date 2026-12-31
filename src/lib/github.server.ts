/**
 * Publishing to GitHub. Every publish uses a fresh sign-in token that is revoked
 * when the publish ends, so no GitHub access is ever stored.
 */

import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";

import type { PublishChoices, PublishFile } from "@/lib/github-publish";

const API = "https://api.github.com";
const STATE_MINUTES = 15;

export class GithubError extends Error {
  constructor(
    message: string,
    readonly status = 0,
  ) {
    super(message);
    this.name = "GithubError";
  }
}

export interface GithubRepo {
  id: number;
  full_name: string;
  html_url: string;
  private: boolean;
  default_branch: string;
  permissions?: { push?: boolean };
}

export interface PublishState {
  userId: string;
  projectId: string;
  isPrivate: boolean;
  /** Fingerprint of the chosen files and details, which stay in the student's browser. */
  choices: string;
}

export const choicesDigest = ({
  name,
  description,
  message,
  excluded,
  changesOnly,
}: PublishChoices) =>
  createHash("sha256")
    .update(JSON.stringify([name, description, message, excluded, changesOnly]))
    .digest("base64url");

function config() {
  const id = process.env["GITHUB_OAUTH_CLIENT_ID"];
  const secret = process.env["GITHUB_OAUTH_CLIENT_SECRET"];
  return id && secret ? { id, secret } : null;
}

export const githubConfigured = () => config() !== null;

function requireConfig() {
  const found = config();
  if (!found) throw new GithubError("GitHub publishing isn't available yet.");
  return found;
}

const sign = (body: string, secret: string) =>
  createHmac("sha256", secret).update(`github-publish:${body}`).digest();

/** Ties the GitHub sign-in to one user, one project and a short time window. */
export function createState(state: PublishState, now = Date.now()): string {
  const body = Buffer.from(
    JSON.stringify({ ...state, exp: now + STATE_MINUTES * 60_000, nonce: randomUUID() }),
  ).toString("base64url");
  return `${body}.${sign(body, requireConfig().secret).toString("base64url")}`;
}

export function readState(value: string, userId: string, now = Date.now()): PublishState {
  const failed = new GithubError("This GitHub sign-in has expired. Start again from your project.");
  const [body, signature] = value.split(".");
  if (!body || !signature) throw failed;
  const expected = sign(body, requireConfig().secret);
  const actual = Buffer.from(signature, "base64url");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw failed;
  const state = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as PublishState & {
    exp: number;
  };
  if (state.exp < now || state.userId !== userId) throw failed;
  return {
    userId,
    projectId: state.projectId,
    isPrivate: state.isPrivate,
    choices: state.choices,
  };
}

const scopeFor = (isPrivate: boolean) => (isPrivate ? "repo" : "public_repo");

export function authorizeUrl(state: string, isPrivate: boolean): string {
  const url = new URL("https://github.com/login/oauth/authorize");
  url.searchParams.set("client_id", requireConfig().id);
  url.searchParams.set("scope", scopeFor(isPrivate));
  url.searchParams.set("state", state);
  return url.toString();
}

export async function exchangeCode(code: string, isPrivate: boolean): Promise<string> {
  const { id, secret } = requireConfig();
  const response = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ client_id: id, client_secret: secret, code }),
    signal: AbortSignal.timeout(20_000),
  });
  const data = (await response.json().catch(() => ({}))) as {
    access_token?: string;
    scope?: string;
    error?: string;
  };
  if (!data.access_token) {
    console.error("[github] code exchange failed", response.status, data.error);
    throw new GithubError("GitHub sign-in didn't finish. Start again from your project.");
  }
  const granted = (data.scope ?? "").split(/[\s,]+/);
  if (!granted.includes("repo") && !granted.includes(scopeFor(isPrivate))) {
    await revokeToken(data.access_token);
    throw new GithubError("GitHub didn't allow access to create a repository.");
  }
  return data.access_token;
}

/** Best effort: a failure here must not turn a finished publish into an error. */
export async function revokeToken(token: string): Promise<void> {
  try {
    const { id, secret } = requireConfig();
    const response = await fetch(`${API}/applications/${id}/token`, {
      method: "DELETE",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`,
        "Content-Type": "application/json",
        "User-Agent": "GetProjectHelper",
      },
      body: JSON.stringify({ access_token: token }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) console.error("[github] token revoke failed", response.status);
  } catch {
    console.error("[github] token revoke failed");
  }
}

async function call<T>(token: string, method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "User-Agent": "GetProjectHelper",
      "X-GitHub-Api-Version": "2022-11-28",
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: body === undefined ? null : JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    // Never log the request: it carries the token and the student's files.
    console.error(
      "[github]",
      method,
      path.replace(/\/repos\/[^/]+\/[^/]+/, "/repos/…"),
      response.status,
    );
    throw new GithubError(
      response.status === 403 || response.status === 429
        ? "GitHub is refusing changes right now. Wait a few minutes and try again."
        : "GitHub couldn't save the project. Please try again.",
      response.status,
    );
  }
  return (await response.json()) as T;
}

/** The repository from an earlier publish, or null when it is gone or belongs to another account. */
export async function findRepo(token: string, repoId: number): Promise<GithubRepo | null> {
  try {
    const repo = await call<GithubRepo>(token, "GET", `/repositories/${repoId}`);
    return repo.permissions?.push ? repo : null;
  } catch (error) {
    if (error instanceof GithubError && error.status === 404) return null;
    throw error;
  }
}

/** Creates a new repository; an existing one with the same name is never touched. */
export async function createRepo(
  token: string,
  name: string,
  description: string,
  isPrivate: boolean,
): Promise<GithubRepo> {
  for (let attempt = 1; attempt <= 6; attempt++) {
    try {
      return await call<GithubRepo>(token, "POST", "/user/repos", {
        name: attempt === 1 ? name : `${name}-${attempt}`,
        description,
        private: isPrivate,
        // Gives the repository a first commit; GitHub rejects file uploads without one.
        auto_init: true,
      });
    } catch (error) {
      if (!(error instanceof GithubError) || error.status !== 422) throw error;
    }
  }
  throw new GithubError(`You already have several repositories named ${name}. Rename one first.`);
}

/** Adds one commit with every project file. Files added on GitHub itself are kept. */
export async function commitFiles(
  token: string,
  repo: GithubRepo,
  files: PublishFile[],
  message: string,
  wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
): Promise<{ changed: boolean }> {
  const base = `/repos/${repo.full_name}`;
  const ref = `heads/${repo.default_branch.split("/").map(encodeURIComponent).join("/")}`;

  let parent = "";
  for (let attempt = 1; !parent; attempt++) {
    try {
      const head = await call<{ object: { sha: string } }>(token, "GET", `${base}/git/ref/${ref}`);
      parent = head.object.sha;
    } catch (error) {
      // A new repository can take a moment before its first commit is readable.
      const starting = error instanceof GithubError && [404, 409].includes(error.status);
      if (!starting || attempt === 5) throw error;
      await wait(1000);
    }
  }
  const current = await call<{ tree: { sha: string } }>(
    token,
    "GET",
    `${base}/git/commits/${parent}`,
  );

  const emptyBlob = files.some((file) => !file.content)
    ? await call<{ sha: string }>(token, "POST", `${base}/git/blobs`, {
        content: "",
        encoding: "utf-8",
      })
    : null;
  const tree = await call<{ sha: string }>(token, "POST", `${base}/git/trees`, {
    base_tree: current.tree.sha,
    tree: files.map(({ path, content }) => ({
      path,
      mode: "100644",
      type: "blob",
      ...(content ? { content } : { sha: emptyBlob?.sha }),
    })),
  });
  if (tree.sha === current.tree.sha) return { changed: false };

  const commit = await call<{ sha: string }>(token, "POST", `${base}/git/commits`, {
    message,
    tree: tree.sha,
    parents: [parent],
  });
  await call(token, "PATCH", `${base}/git/refs/${ref}`, { sha: commit.sha, force: false });
  return { changed: true };
}
