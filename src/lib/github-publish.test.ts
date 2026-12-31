import { describe, expect, it } from "vitest";

import {
  listPublishFiles,
  planPublish,
  publishChoicesSchema,
  repoNameFrom,
} from "./github-publish";

const project = { name: "Demo", description: "A small demo." };
const own = (plan: { files: { path: string }[] }) =>
  plan.files.map((f) => f.path).filter((path) => !["README.md", ".gitignore"].includes(path));
const file = (path: string, content = "x") => ({ path, type: "file", content });

describe("what goes to GitHub", () => {
  it("leaves out private files and workflows but keeps the example settings", () => {
    const plan = planPublish(
      [
        file("src/app.py"),
        { path: "src", type: "directory", content: "" },
        file(".env"),
        file("api/.env.local"),
        file(".env.example"),
        file(".gitignore"),
        file("keys/server.pem"),
        file(".git/config"),
        file(".github/workflows/ci.yml"),
      ],
      project,
    );
    expect(own(plan)).toEqual([".env.example", "src/app.py"]);
    expect(plan.skipped).toHaveLength(5);
  });

  it("spots real keys but not placeholders", () => {
    const plan = planPublish(
      [
        file("a.py", `key = "AKIA${"A".repeat(16)}"`),
        file("b.py", `key = "sk-proj-${"a1".repeat(20)}"`),
        file("c.py", 'key = os.environ["OPENAI_API_KEY"]  # sk-your-key-here'),
      ],
      project,
    );
    expect(plan.secrets).toEqual(["a.py", "b.py"]);
  });

  it("leaves out unticked files, and a key only matters in a file that is pushed", () => {
    const entries = [file("a.py"), file("b.py", `AKIA${"A".repeat(16)}`), file("c.py")];
    const plan = planPublish(entries, project, ["b.py", "c.py"]);
    expect(own(plan)).toEqual(["a.py"]);
    expect(plan.secrets).toEqual([]);
  });

  it("tells the student why a file can't be pushed", () => {
    const entries = [
      file("a.py"),
      file("b.py", ""),
      file(".env"),
      file("k.py", `AKIA${"A".repeat(16)}`),
      { path: "src", type: "directory", content: "" },
    ];
    const listed = Object.fromEntries(listPublishFiles(entries).map((f) => [f.path, f.status]));
    expect(listed).toEqual({
      "a.py": "ready",
      "b.py": "empty",
      ".env": "private",
      "k.py": "secret",
      "src/.gitkeep": "ready",
      "README.md": "ready",
      ".gitignore": "ready",
    });
  });

  it("accepts only names GitHub allows", () => {
    const ok = (name: string) =>
      publishChoicesSchema.safeParse({ name, description: "", message: "m", excluded: [] }).success;
    expect(["demo", "My_app.v2", "a-b"].every(ok)).toBe(true);
    expect(["", "..", "a b", "me/demo", "demo.git"].some(ok)).toBe(false);
  });

  it("does not count blank files or the added README as finished work", () => {
    const notebook = JSON.stringify({ cells: [], nbformat: 4 });
    expect(planPublish([file("a.py", ""), file("n.ipynb", notebook)], project).finished).toBe(
      false,
    );
    expect(planPublish([file("a.py", ""), file("b.py")], project).finished).toBe(true);
  });

  it("never pushes instructions that were saved as a file", () => {
    const plan = planPublish([file("a.py"), file("Project files")], project);
    expect(own(plan)).toEqual(["a.py"]);
  });

  it("lists only the pushed files in the README", () => {
    const plan = planPublish([file("a.py"), file("b.py")], project, ["b.py"]);
    const readme = plan.files.find((f) => f.path === "README.md")?.content;
    expect(readme).toContain("── a.py");
    expect(readme).not.toContain("b.py");
  });

  it("still lists files in the README that are on GitHub but left out this time", () => {
    const entries = [file("a.py"), file("b.py")];
    const plan = planPublish(entries, project, ["b.py"], new Set(["b.py"]));
    expect(own(plan)).toEqual(["a.py"]);
    expect(plan.files.find((f) => f.path === "README.md")?.content).toContain("── b.py");
  });

  it("checks the finished README for keys", () => {
    const leaky = { name: "Demo", description: `AKIA${"A".repeat(16)}` };
    expect(planPublish([file("a.py")], leaky).secrets).toEqual(["README.md"]);
  });

  it("makes a valid repository name from any title", () => {
    expect(repoNameFrom("  Café Sales: Demand & Stock! ")).toBe("cafe-sales-demand-stock");
    expect(repoNameFrom("परियोजना")).toBe("my-project");
    expect(repoNameFrom("a".repeat(59) + " b")).toBe("a".repeat(59));
  });
});
