import { beforeEach, describe, expect, it, vi } from "vitest";

const { github, sync, upsert, update, patch } = vi.hoisted(() => ({
  github: {
    authorizeUrl: vi.fn(),
    choicesDigest: vi.fn(),
    commitFiles: vi.fn(),
    createRepo: vi.fn(),
    createState: vi.fn(),
    exchangeCode: vi.fn(),
    findRepo: vi.fn(),
    githubConfigured: vi.fn(),
    readState: vi.fn(),
    revokeToken: vi.fn(),
  },
  sync: vi.fn(),
  upsert: vi.fn(),
  update: vi.fn(),
  patch: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({
    middleware: () => ({ inputValidator: () => ({ handler: (handler: unknown) => handler }) }),
  }),
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/github.server", () => github);
vi.mock("@/lib/project-workspace.server", () => ({ syncProjectWorkspace: sync }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: () => ({
      upsert,
      update: (values: unknown) => {
        patch(values);
        return { eq: update };
      },
    }),
  },
}));

import {
  finishGithubPublish,
  getGithubChanges,
  getGithubPublish,
  getGithubReadme,
  startGithubPublish,
} from "./github.functions";

type Handler<T> = (input: { data: unknown; context: unknown }) => Promise<T>;
const saved = {
  github_repo_id: 7,
  full_name: "sam/demo",
  html_url: "https://github.com/sam/demo",
  is_private: true,
  published_at: null,
};
const repo = { id: 7, full_name: "sam/demo", html_url: saved.html_url, private: true };

let rows: Record<string, { data: unknown; error?: unknown }>;
const supabase = {
  from: (table: string) => {
    const query = {
      select: () => query,
      eq: () => query,
      order: async () => rows[table] ?? { data: [] },
      maybeSingle: async () => rows[table],
    };
    return query;
  },
};
const context = { userId: "u1", supabase };
const choices = {
  name: "demo",
  description: "About it",
  message: "First push",
  excluded: [] as string[],
};
const start = (isPrivate = false) =>
  (startGithubPublish as unknown as Handler<{ url: string }>)({
    data: { projectId: "p1", isPrivate, choices },
    context,
  });
const finish = (chosen = choices) =>
  (finishGithubPublish as unknown as Handler<{ changed: boolean }>)({
    data: { code: "c", state: "s", choices: chosen },
    context,
  });

beforeEach(() => {
  vi.resetAllMocks();
  rows = {
    projects: { data: { name: "Demo", description: "About\n it" } },
    project_github_repos: { data: null },
    project_workspace_entries: { data: [{ path: "a.py", type: "file", content: "print(1)" }] },
  };
  github.githubConfigured.mockReturnValue(true);
  github.choicesDigest.mockImplementation((value: unknown) => JSON.stringify(value));
  github.readState.mockReturnValue({
    userId: "u1",
    projectId: "p1",
    isPrivate: false,
    choices: JSON.stringify(choices),
  });
  github.exchangeCode.mockResolvedValue("token");
  github.createRepo.mockResolvedValue(repo);
  github.commitFiles.mockResolvedValue({ changed: true });
  upsert.mockResolvedValue({ error: null });
  update.mockResolvedValue({ error: null });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("publishing to GitHub", () => {
  it("stays hidden until the keys and the table exist", async () => {
    const info = getGithubPublish as unknown as Handler<{ available: boolean }>;
    const input = { data: { projectId: "p1" }, context };
    expect((await info(input)).available).toBe(true);
    rows["project_github_repos"] = { data: null, error: { code: "42P01" } };
    expect((await info(input)).available).toBe(false);
    github.githubConfigured.mockReturnValue(false);
    expect((await info(input)).available).toBe(false);
  });

  it("stops before GitHub for other people's projects, leaked keys and blank projects", async () => {
    rows["projects"] = { data: null };
    await expect(start()).rejects.toThrow(/owner/);
    rows["projects"] = { data: { name: "Demo", description: null } };
    rows["project_workspace_entries"] = {
      data: [{ path: "a.py", type: "file", content: `AKIA${"A".repeat(16)}` }],
    };
    await expect(start()).rejects.toThrow(/a\.py/);
    rows["project_workspace_entries"] = { data: [{ path: "a.py", type: "file", content: "" }] };
    await expect(start()).rejects.toThrow(/Build a step/);
    expect(github.createState).not.toHaveBeenCalled();
  });

  it("keeps the visibility of a repository that already exists", async () => {
    rows["project_github_repos"] = { data: saved };
    await start(false);
    expect(github.createState).toHaveBeenCalledWith(expect.objectContaining({ isPrivate: true }));
  });

  it("still publishes a completed project, whose files can no longer sync", async () => {
    sync.mockRejectedValue(new Error("read only"));
    await expect(finish()).resolves.toMatchObject({ changed: true });
  });

  it("creates the repository once, saves the link first and revokes access", async () => {
    await finish();
    expect(github.createRepo).toHaveBeenCalledWith("token", "demo", "About it", false);
    expect(upsert.mock.invocationCallOrder[0]).toBeLessThan(
      github.commitFiles.mock.invocationCallOrder[0]!,
    );
    expect(github.revokeToken).toHaveBeenCalledWith("token");
  });

  it("updates the same repository next time", async () => {
    rows["project_github_repos"] = { data: saved };
    github.findRepo.mockResolvedValue(repo);
    await finish();
    expect(github.createRepo).not.toHaveBeenCalled();
    expect(github.commitFiles.mock.calls[0]![3]).toBe("First push");
  });

  it("pushes only the ticked files", async () => {
    rows["project_workspace_entries"] = {
      data: ["a.py", "b.py"].map((path) => ({ path, type: "file", content: "x" })),
    };
    const chosen = { ...choices, excluded: ["b.py"] };
    github.readState.mockReturnValue({
      userId: "u1",
      projectId: "p1",
      isPrivate: false,
      choices: JSON.stringify(chosen),
    });
    await finish(chosen);
    const pushed = github.commitFiles.mock.calls[0]![2] as { path: string }[];
    expect(pushed.map((file) => file.path)).toEqual([".gitignore", "a.py", "README.md"]);
  });

  it("commits only the changed files from the build page, and shows what is left", async () => {
    const entries = (b: string) => ({
      data: [
        { path: "a.py", type: "file", content: "print(1)" },
        { path: "b.py", type: "file", content: b },
        { path: "c.py", type: "file", content: "" },
      ],
    });
    const list = getGithubChanges as unknown as Handler<{
      changes: { path: string; change: string }[];
      unbuilt: number;
      excluded: string[];
    }>;
    const changes = async () => (await list({ data: { projectId: "p1" }, context })).changes;
    const commit = async (excluded: string[]) => {
      const chosen = { ...choices, excluded, changesOnly: true };
      github.readState.mockReturnValue({
        userId: "u1",
        projectId: "p1",
        isPrivate: false,
        choices: JSON.stringify(chosen),
      });
      await finish(chosen);
      const { pushed_files } = patch.mock.calls.at(-1)![0] as { pushed_files: object };
      rows["project_github_repos"] = {
        data: { ...saved, published_at: "2026-12-30T00:00:00Z", pushed_files },
      };
      const sent = (github.commitFiles.mock.calls.at(-1)?.[2] ?? []) as { path: string }[];
      return sent.map((file) => file.path);
    };
    github.findRepo.mockResolvedValue(repo);

    rows["project_workspace_entries"] = entries("one");
    const first = await list({ data: { projectId: "p1" }, context });
    expect(first).toMatchObject({ unbuilt: 1, excluded: ["c.py"] });
    expect(first.changes.every((file) => file.change === "new")).toBe(true);
    expect(await commit(first.excluded)).toEqual([".gitignore", "a.py", "b.py", "README.md"]);
    expect(await changes()).toEqual([]);

    rows["project_workspace_entries"] = entries("two");
    expect(await changes()).toEqual([{ path: "b.py", change: "changed" }]);
    expect(await commit(["c.py"])).toEqual(["b.py"]);
    expect(await changes()).toEqual([]);

    // A changed file that is left out stays on the list.
    rows["project_workspace_entries"] = entries("three");
    github.commitFiles.mockClear();
    await commit(["b.py", "c.py"]);
    expect(github.commitFiles).not.toHaveBeenCalled();
    expect(await changes()).toEqual([{ path: "b.py", change: "changed" }]);
  });

  it("previews the same README that is pushed", async () => {
    const preview = getGithubReadme as unknown as Handler<{ content: string }>;
    const { content } = await preview({ data: { projectId: "p1", excluded: [] }, context });
    await finish();
    const pushed = github.commitFiles.mock.calls[0]![2] as { path: string; content: string }[];
    expect(content).toMatch(/^# Demo\n\nAbout it\n/);
    expect(pushed.find((file) => file.path === "README.md")?.content).toBe(content);
  });

  it("stops when the project details can't be read, so the README has no silent gaps", async () => {
    rows["build_sections"] = { data: null, error: { code: "500" } };
    await expect(finish()).rejects.toThrow(/project details/);
    expect(github.exchangeCode).not.toHaveBeenCalled();
  });

  it("pushes nothing when the choices differ from the ones confirmed", async () => {
    await expect(finish({ ...choices, name: "other" })).rejects.toThrow(/Start again/);
    expect(github.exchangeCode).not.toHaveBeenCalled();
  });

  it("revokes access when the upload fails, and does not mark it published", async () => {
    github.commitFiles.mockRejectedValue(new Error("down"));
    await expect(finish()).rejects.toThrow("down");
    expect(github.revokeToken).toHaveBeenCalledWith("token");
    expect(update).not.toHaveBeenCalled();
  });
});
