import { describe, expect, it } from "vitest";
import {
  fixedPartIndex,
  fixRounds,
  includesCode,
  partsWithFixes,
  replaceCode,
} from "./fix-history";
import { buildNotebook } from "./notebook";
import { collectWorkspace } from "./project-workspace";

const parts = [
  { title: "Load", file: "src/app.py", code: "data = load()" },
  { title: "Count", file: "src/app.py", code: "total = 0\nprint(total)" },
];

describe("fix history", () => {
  it("reads both the old single fix and the newer list", () => {
    expect(fixRounds({ diagnosis: "x", fixed_blocks: [] })).toHaveLength(1);
    expect(fixRounds({ rounds: [{}, {}] })).toHaveLength(2);
    expect(fixRounds(null)).toEqual([]);
  });

  it("finds the right part when the number is wrong, and gives up when it is unclear", () => {
    expect(fixedPartIndex(parts, { part_number: 1, title: "Count" })).toBe(1);
    expect(fixedPartIndex(parts, { part_number: 9, title: "count" })).toBe(1);
    expect(
      fixedPartIndex(parts, { part_number: 2, title: "Count (fixed)", file: "src/app.py" }),
    ).toBe(1);
    expect(fixedPartIndex(parts, { part_number: 9, title: "Other", file: "src/app.py" })).toBe(-1);
  });

  it("applies later fixes on top of earlier ones and leaves the original parts alone", () => {
    const before = structuredClone(parts);
    const now = partsWithFixes(parts, [
      { fixed_blocks: [{ part_number: 2, file: "", code: "total = 1" }] },
      { fixed_blocks: [{ part_number: 2, code: "total = 2" }] },
    ]);
    expect(now[1]).toEqual({ title: "Count", file: "src/app.py", code: "total = 2" });
    expect(parts).toEqual(before);
  });

  it("replaces only an exact single match and keeps its indent", () => {
    const file = "class A:\n    def run(self):\n        return 1\n\nx = 1\nx = 1\n";
    expect(
      replaceCode("a.py", file, "def run(self):\n\n    return 1", "def run(self):\n    return 2"),
    ).toBe("class A:\n    def run(self):\n        return 2\n\nx = 1\nx = 1\n");
    expect(replaceCode("a.py", file, "x = 1", "x = 2")).toBeNull();
    expect(replaceCode("a.py", file, "missing()", "x")).toBeNull();
  });

  it("fixes one notebook cell", () => {
    const notebook = JSON.stringify(
      buildNotebook([
        { title: "A", code: "a = 1" },
        { title: "B", code: "b = 1\nprint(b)" },
      ]),
    );
    const next = replaceCode("n.ipynb", notebook, "b = 1\nprint(b)", "b = 2\nprint(b)")!;
    expect(JSON.parse(next).cells[3].source).toEqual(["b = 2\n", "print(b)"]);
    expect(includesCode("n.ipynb", next, "a = 1")).toBe(true);
  });
});

describe("fixes in the saved workspace", () => {
  const content = (
    fix_notes: object,
    files = "import os\n\ndata = load()\n\ntotal = 0\nprint(total)\n",
  ) =>
    collectWorkspace([
      { position: 1, files: [{ path: "src/app.py", content: files }], blocks: parts, fix_notes },
    ]).find((entry) => entry.path === "src/app.py")?.content;

  it("changes only the fixed part of a complete file", () => {
    const fixed = "import os\n\ndata = load()\n\ntotal = 5\nprint(total)\n";
    const fixed_blocks = [
      { part_number: 2, title: "Count", file: "", code: "total = 5\nprint(total)" },
    ];
    expect(content({ rounds: [{ fixed_blocks }] })).toBe(fixed);
    expect(content({ diagnosis: "old format", fixed_blocks })).toBe(fixed);
  });

  it("never drops code it cannot match", () => {
    const other = "import os\n\nsomething_else()\n";
    expect(
      content({ rounds: [{ fixed_blocks: [{ part_number: 2, code: "total = 5" }] }] }, other),
    ).toBe(other);
  });
});
