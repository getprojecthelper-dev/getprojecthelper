import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  authorizeUrl,
  commitFiles,
  createRepo,
  createState,
  exchangeCode,
  findRepo,
  readState,
  type GithubRepo,
} from "./github.server";

const fetchMock = vi.fn();
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const repo: GithubRepo = {
  id: 7,
  full_name: "sam/demo",
  html_url: "https://github.com/sam/demo",
  private: false,
  default_branch: "main",
};
const sent = (index: number) => {
  const [url, init] = fetchMock.mock.calls[index] as [string, RequestInit];
  return { url, method: init.method, body: init.body ? JSON.parse(String(init.body)) : undefined };
};

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("GITHUB_OAUTH_CLIENT_ID", "client");
  vi.stubEnv("GITHUB_OAUTH_CLIENT_SECRET", "secret");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("GitHub sign-in", () => {
  const state = { userId: "u1", projectId: "p1", isPrivate: true, choices: "digest" };

  it("accepts its own state and rejects another user, a changed value and an old one", () => {
    const value = createState(state, 1000);
    expect(readState(value, "u1", 2000)).toEqual(state);
    expect(() => readState(value, "u2", 2000)).toThrow(/expired/);
    expect(() => readState(value, "u1", 1000 + 16 * 60_000)).toThrow(/expired/);
    const forged = Buffer.from(JSON.stringify({ ...state, userId: "u2", exp: 9e15 }));
    const swapped = `${forged.toString("base64url")}.${value.split(".")[1]}`;
    expect(() => readState(swapped, "u2", 2000)).toThrow(/expired/);
    expect(() => readState("junk", "u1")).toThrow(/expired/);
  });

  it("asks only for the access the chosen visibility needs", () => {
    expect(new URL(authorizeUrl("s", false)).searchParams.get("scope")).toBe("public_repo");
    expect(new URL(authorizeUrl("s", true)).searchParams.get("scope")).toBe("repo");
  });

  it("revokes a token that came back without enough access", async () => {
    fetchMock.mockResolvedValueOnce(json({ access_token: "t", scope: "public_repo" }));
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await expect(exchangeCode("c", true)).rejects.toThrow(/didn't allow/);
    expect(sent(1)).toMatchObject({ method: "DELETE", body: { access_token: "t" } });
  });
});

describe("GitHub repositories", () => {
  it("picks another name instead of touching a repository that exists", async () => {
    fetchMock.mockResolvedValueOnce(json({}, 422)).mockResolvedValueOnce(json(repo, 201));
    await createRepo("t", "demo", "", false);
    expect(sent(0).body.name).toBe("demo");
    expect(sent(1).body.name).toBe("demo-2");
  });

  it("does not reuse a repository that is gone or read-only", async () => {
    fetchMock.mockResolvedValueOnce(json({}, 404));
    expect(await findRepo("t", 7)).toBeNull();
    fetchMock.mockResolvedValueOnce(json({ ...repo, permissions: { push: false } }));
    expect(await findRepo("t", 7)).toBeNull();
    fetchMock.mockResolvedValueOnce(json({}, 500));
    await expect(findRepo("t", 7)).rejects.toThrow();
  });

  it("waits for a new repository, then adds one commit without forcing", async () => {
    fetchMock
      .mockResolvedValueOnce(json({}, 409))
      .mockResolvedValueOnce(json({ object: { sha: "head" } }))
      .mockResolvedValueOnce(json({ tree: { sha: "tree1" } }))
      .mockResolvedValueOnce(json({ sha: "blank" }, 201))
      .mockResolvedValueOnce(json({ sha: "tree2" }, 201))
      .mockResolvedValueOnce(json({ sha: "commit" }, 201))
      .mockResolvedValueOnce(json({}));
    const wait = vi.fn().mockResolvedValue(undefined);
    const files = [
      { path: "a.py", content: "print(1)" },
      { path: "b/__init__.py", content: "" },
    ];
    expect(await commitFiles("t", repo, files, "Add", wait)).toEqual({ changed: true });
    expect(wait).toHaveBeenCalledTimes(1);
    expect(sent(4).body).toEqual({
      base_tree: "tree1",
      tree: [
        { path: "a.py", mode: "100644", type: "blob", content: "print(1)" },
        { path: "b/__init__.py", mode: "100644", type: "blob", sha: "blank" },
      ],
    });
    expect(sent(5).body.parents).toEqual(["head"]);
    expect(sent(6)).toMatchObject({ method: "PATCH", body: { sha: "commit", force: false } });
  });

  it("adds no commit when nothing changed", async () => {
    fetchMock
      .mockResolvedValueOnce(json({ object: { sha: "head" } }))
      .mockResolvedValueOnce(json({ tree: { sha: "same" } }))
      .mockResolvedValueOnce(json({ sha: "same" }, 201));
    const result = await commitFiles("t", repo, [{ path: "a", content: "x" }], "Update");
    expect(result).toEqual({ changed: false });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
