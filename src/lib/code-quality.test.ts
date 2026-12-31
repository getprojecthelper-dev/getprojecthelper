import { describe, expect, it } from "vitest";
import { CODE_ACCURACY_INSTRUCTIONS, codeLevelInstructions, savedCodeContext } from "./code-quality";

describe("selected code level", () => {
  it("keeps Easy beginner-readable without dropping correctness", () => {
    const instruction = codeLevelInstructions("easy");
    expect(instruction).toContain("EASY / BEGINNER");
    expect(instruction).toContain("plain loops and explicit if/else");
    expect(instruction).toContain("Avoid unnecessary classes");
    expect(instruction).toContain("Preserve real computation, validation, security and edge-case handling");
    expect(instruction).toContain("must not silently upgrade");
  });
  it("keeps Intermediate balanced and Hard production-oriented", () => {
    expect(codeLevelInstructions("intermediate")).toContain("INTERMEDIATE");
    expect(codeLevelInstructions("advanced")).toContain("PRODUCTION / HARD");
    expect(codeLevelInstructions("advanced")).not.toContain("EASY / BEGINNER");
    expect(codeLevelInstructions(null)).toBe(codeLevelInstructions("intermediate"));
  });
  it("requires concrete accuracy checks without fabricated execution claims", () => {
    expect(CODE_ACCURACY_INSTRUCTIONS).toContain("API signatures");
    expect(CODE_ACCURACY_INSTRUCTIONS).toContain("Never invent dataset columns");
    expect(CODE_ACCURACY_INSTRUCTIONS).toContain("do not say the code ran or tests passed unless execution evidence is supplied");
  });
});

describe("saved code context", () => {
  it("supplies actual current code so generation can preserve previous work", () => {
    const result = savedCodeContext([{ path: "src/main.py", content: "total = 2 + 3\nprint(total)" }]);
    expect(result).toContain("src/main.py");
    expect(result).toContain("total = 2 + 3");
    expect(result).toContain("preserve existing behavior");
  });
  it("does not pass partial large files off as complete source", () => {
    const result = savedCodeContext([
      { path: "large.py", content: "x".repeat(60_001) },
      { path: "small.py", content: "print(5)" },
    ]);
    expect(result).not.toContain("x".repeat(100));
    expect(result).toContain("Contents omitted due to context size: large.py");
    expect(result).toContain("Do not assume these files are empty");
    expect(result).toContain("print(5)");
  });
});