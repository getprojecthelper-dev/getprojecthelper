import { describe, expect, it } from "vitest";

import {
  listPublishFiles,
  planPublish,
  publishChoicesSchema,
  repoNameFrom,
} from "./github-publish";

const file = (path: string, content = "x") => ({ path, type: "file", content });

describe("what goes to GitHub", () => {
  it("leaves out private files and workflows but keeps the example settings", () => {
    const plan = planPublish([
      file("src/app.py"),
      { path: "src", type: "directory", content: "" },
      file(".env"),
      file("api/.env.local"),
      file(".env.example"),
      file(".gitignore"),
      file("keys/server.pem"),
      file(".git/config"),
      file(".github/workflows/ci.yml"),
    ]);
    expect(plan.files.map((f) => f.path)).toEqual(["src/app.py", ".env.example", ".gitignore"]);
    expect(plan.skipped).toHaveLength(5);
  });

  it("spots real keys but not placeholders", () => {
    const plan = planPublish([
      file("a.py", `key = "AKIA${"A".repeat(16)}"`),
      file("b.py", `key = "sk-proj-${"a1".repeat(20)}"`),
      file("c.py", 'key = os.environ["OPENAI_API_KEY"]  # sk-your-key-here'),
    ]);
    expect(plan.secrets).toEqual(["a.py", "b.py"]);
  });

  it("leaves out unticked files, and a key only matters in a file that is pushed", () => {
    const entries = [file("a.py"), file("b.py", `AKIA${"A".repeat(16)}`), file("c.py")];
    const plan = planPublish(entries, ["b.py", "c.py"]);
    expect(plan.files.map((f) => f.path)).toEqual(["a.py"]);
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
    expect(listPublishFiles(entries).map((f) => f.status)).toEqual([
      "ready",
      "empty",
      "private",
      "secret",
    ]);
  });

  it("accepts only names GitHub allows", () => {
    const ok = (name: string) =>
      publishChoicesSchema.safeParse({ name, description: "", message: "m", excluded: [] }).success;
    expect(["demo", "My_app.v2", "a-b"].every(ok)).toBe(true);
    expect(["", "..", "a b", "me/demo", "demo.git"].some(ok)).toBe(false);
  });

  it("counts files that are not built yet", () => {
    expect(planPublish([file("a.py", ""), file("b.py")]).empty).toBe(1);
  });

  it("makes a valid repository name from any title", () => {
    expect(repoNameFrom("  Café Sales: Demand & Stock! ")).toBe("cafe-sales-demand-stock");
    expect(repoNameFrom("परियोजना")).toBe("my-project");
    expect(repoNameFrom("a".repeat(59) + " b")).toBe("a".repeat(59));
  });
});
