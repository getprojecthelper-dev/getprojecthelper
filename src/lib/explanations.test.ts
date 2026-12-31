import { describe, expect, it } from "vitest";

import { readExplanation, trimExplanations } from "./explanations";
import { buildNotebook, savedCells } from "./notebook";
import { collectWorkspace } from "./project-workspace";

const long = {
  explanation: ["One.", "For example, a `Churn` column matches.", "Two.", "Three.", "Four."],
  why: ["Because.", "Also because."],
  example: "`Churn` → `Churn`",
  parameters: [{ name: "names", value: "churn", why: "Common." }],
};

describe("the text beside a part", () => {
  it("shows a few lines, never the same example twice, and tucks the rest away", () => {
    expect(readExplanation(long)).toEqual({
      what: ["One.", "Two.", "Three."],
      why: "Because.",
      example: long.example,
      more: ["Four.", "Also because."],
      choices: long.parameters,
    });
    expect(readExplanation({})).toMatchObject({ what: [], why: "", more: [], choices: [] });
  });

  it("keeps new steps within the limits and leaves the code alone", () => {
    const [block] = trimExplanations([{ ...long, code: "x = 1", analogy: "Like boxes." }]);
    expect(block).toMatchObject({ code: "x = 1", analogy: "", why: ["Because."] });
    expect(block?.explanation).toHaveLength(3);
  });
});

describe("a part that holds a whole notebook", () => {
  const code = JSON.stringify(buildNotebook([{ title: "Load", code: "import os\nprint(1)" }]));

  it("is read as cells, unlike ordinary code", () => {
    expect(savedCells(code)).toEqual(["import os\nprint(1)"]);
    expect(savedCells('{"a": 1}')).toBeNull();
    expect(savedCells("{broken")).toBeNull();
    expect(savedCells("print(1)")).toBeNull();
  });

  it("is saved as that notebook, not as text inside another one", () => {
    const [file] = collectWorkspace([
      { position: 1, blocks: [{ file: "a.ipynb — cell: 1", code }] },
    ]);
    expect(savedCells(file?.content ?? "")).toEqual(["import os\nprint(1)"]);
  });
});
