/** Rules for what goes to GitHub. Pure logic, shared by the page, the server and tests. */

import { z } from "zod";

import {
  README,
  buildReadme,
  isStray,
  isUnbuilt,
  repoEntries,
  type RepoEntry,
  type RepoProject,
} from "@/lib/repo-files";

/** What the student chose on the GitHub page. The server checks it again before pushing. */
export const publishChoicesSchema = z.object({
  name: z
    .string()
    .trim()
    .max(100)
    .regex(
      /^(?!\.{1,2}$)(?!.*\.git$)[A-Za-z0-9._-]+$/i,
      "Use only letters, numbers, dots, hyphens and underscores in the repository name.",
    ),
  description: z
    .string()
    .max(300)
    .transform((value) => value.replace(/\s+/g, " ").trim()),
  message: z.string().trim().min(1).max(200),
  /** Files the student left out. */
  excluded: z.array(z.string().max(500)).max(5000),
  /** Set by the build page: send only what changed since the last push. */
  changesOnly: z.boolean().default(false),
});
export type PublishChoices = z.infer<typeof publishChoicesSchema>;

export interface PublishListing {
  path: string;
  /** Private, secret and stray files can never be pushed. */
  status: "ready" | "empty" | "private" | "secret" | "stray";
  /** Made for GitHub; the workspace has no such file. */
  added: boolean;
}

export interface PublishFile {
  path: string;
  content: string;
}

export interface PublishPlan {
  files: PublishFile[];
  /** Left out because they are private or GitHub needs extra access for them. */
  skipped: string[];
  /** Files that seem to contain a real key or password. */
  secrets: string[];
  /** False when only blank files and ones made for GitHub are left. */
  finished: boolean;
}

const PRIVATE_FILE =
  /(^|\/)(\.env(\.(?!example$|sample$|template$)[^/]*)?|id_rsa|id_ed25519|[^/]+\.(pem|p12|pfx)|\.git|\.git\/.*)$/i;
const WORKFLOW_FILE = /^\.github\/workflows\//i;

const SECRET_PATTERNS = [
  /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bgh[pousr]_[A-Za-z0-9]{36,}\b/,
  /\bgithub_pat_[A-Za-z0-9_]{50,}\b/,
  /\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{32,}/,
  /\bAIza[0-9A-Za-z_-]{35}\b/,
  /\bxox[abprs]-[0-9A-Za-z-]{20,}/,
  /\b[sr]k_live_[0-9A-Za-z]{20,}/,
];

const hasSecret = (content: string) => SECRET_PATTERNS.some((pattern) => pattern.test(content));
const isPrivate = (path: string) => PRIVATE_FILE.test(path) || WORKFLOW_FILE.test(path);

export function planPublish(
  entries: RepoEntry[],
  project: RepoProject,
  excluded: string[] = [],
  /** Already on GitHub, so the README still lists them when they are left out. */
  published: ReadonlySet<string> = new Set(),
): PublishPlan {
  const plan: PublishPlan = { files: [], skipped: [], secrets: [], finished: false };
  const leftOut = new Set(excluded);
  const listed: PublishFile[] = [];
  for (const { path, content, added } of repoEntries(entries)) {
    if (isStray(path)) continue;
    if (leftOut.has(path)) {
      if (published.has(path)) listed.push({ path, content });
      continue;
    }
    if (isPrivate(path)) {
      plan.skipped.push(path);
      continue;
    }
    if (!added && !isUnbuilt({ path, content })) plan.finished = true;
    const file = { path, content };
    plan.files.push(file);
    listed.push(file);
  }
  // Written last, because it lists the files that will be on GitHub.
  const readme = plan.files.find((file) => file.path === README);
  if (readme) readme.content = buildReadme(readme.content, listed, project);
  plan.secrets = plan.files.filter((file) => hasSecret(file.content)).map((file) => file.path);
  return plan;
}

/** Every file for the repository, with the reason when it can't be pushed. */
export function listPublishFiles(entries: RepoEntry[]): PublishListing[] {
  return repoEntries(entries).map(({ path, content, added = false }) => ({
    path,
    added,
    status: isStray(path)
      ? "stray"
      : isPrivate(path)
        ? "private"
        : hasSecret(content)
          ? "secret"
          : !added && isUnbuilt({ path, content })
            ? "empty"
            : "ready",
  }));
}

/** A GitHub-safe repository name made from the project's title. */
export function repoNameFrom(title: string): string {
  const name = title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 60)
    .replace(/^-+|-+$/g, "");
  return name || "my-project";
}
