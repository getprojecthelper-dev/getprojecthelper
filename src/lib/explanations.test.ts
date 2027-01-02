import { describe, expect, it } from "vitest";

import { readExplanation } from "./explanations";
import { buildNotebook, savedCells } from "./notebook";
import { collectWorkspace } from "./project-workspace";

const long = {
  concept: [" Churn — A member leaving. ", ""],
  explanation: ["One.", "For example, a `Churn` column matches.", "Two.", "Three.", "Four."],
  why: ["Because.", "Also because."],
  example: "`Churn` → `Churn`",
  parameters: [{ name: "names", value: "churn", why: "Common." }],
};

describe("the text beside a part", () => {
  it("puts the main reason before the choices and never gives the same example twice", () => {
    expect(readExplanation(long)).toEqual({
      concept: ["Churn — A member leaving."],
      what: ["One.", "Two.", "Three.", "Four."],
      why: ["Because.", "Also because.", "**names** `churn` — Common."],
      example: long.example,
    });
    expect(readExplanation({})).toEqual({ concept: [], what: [], why: [], example: "" });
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
