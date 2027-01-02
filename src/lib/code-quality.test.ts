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
  it("never drops the file a step works on to make room for the others", () => {
    const files = [
      { path: "a.py", content: "a".repeat(40_000) },
      { path: "target.py", content: "t".repeat(40_000) },
    ];
    expect(savedCodeContext(files)).toContain("omitted due to context size: target.py");
    expect(savedCodeContext(files, ["target.py"])).toContain("omitted due to context size: a.py");
  });
  it("tells the AI which settings exist but never sends their values", () => {
    const result = savedCodeContext(
      [
        { path: ".env", content: "# my key\nAPI_KEY=real-value-1\nexport DB_URL = real-value-2" },
        { path: "certs/server.pem", content: "real-value-3" },
        { path: ".env.example", content: "API_KEY=your_value_here" },
      ],
      [".env"],
    );
    expect(result).not.toContain("real-value");
    expect(result).toContain(".env (sets API_KEY, DB_URL)");
    expect(result).toContain("certs/server.pem");
    expect(result).toContain("your_value_here");
  });
});
