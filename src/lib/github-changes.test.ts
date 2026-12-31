import { describe, expect, it } from "vitest";

import { changedFiles, fingerprints } from "./github-changes.server";

const files = [
  { path: "a.py", content: "1" },
  { path: "b.py", content: "2" },
  { path: "README.md", content: "# Demo" },
];
const publishedAt = "2026-12-30T10:00:00Z";
const savedAt = new Map([
  ["a.py", "2026-12-30T09:00:00+00:00"],
  ["b.py", "2026-12-30T11:00:00+00:00"],
]);

describe("changes since the last push", () => {
  it("calls everything new before the first push", () => {
    expect(changedFiles(files, null, savedAt).map((file) => file.change)).toEqual([
      "new",
      "new",
      "new",
    ]);
  });

  it("finds edited and added files, and ignores ones only saved again", () => {
    const before = fingerprints([files[1]!, { path: "a.py", content: "old" }]);
    expect(changedFiles(files, { publishedAt, files: before }, savedAt)).toEqual([
      { path: "a.py", change: "changed" },
      { path: "README.md", change: "new" },
    ]);
  });

  it("goes by dates for pushes made before fingerprints", () => {
    const paths = changedFiles(files, { publishedAt, files: null }, savedAt).map((f) => f.path);
    expect(paths).toEqual(["b.py", "README.md"]);
  });
});
