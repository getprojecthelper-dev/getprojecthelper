import { describe, expect, it } from "vitest";
import { naturalWritingInstructions } from "./document-revision";

describe("natural writing revision", () => {
  it("works before a score has been calculated", () => {
    const instructions = naturalWritingInstructions(null);
    expect(instructions).toContain("clearer, more natural and specific");
    expect(instructions).not.toContain("review findings");
  });

  it("uses the score findings without changing factual content or promising detector evasion", () => {
    const instructions = naturalWritingInstructions({
      ai_reasons: ["Repeated explanations"],
      suggestions: ["Use precise project terms"],
    });
    expect(instructions).toContain("Repeated explanations");
    expect(instructions).toContain("Use precise project terms");
    expect(instructions).toContain("Preserve the meaning");
    expect(instructions).toContain("existing citations and project relevance");
    expect(instructions).toContain("Do not invent results");
    expect(instructions).toContain("Do not add deliberate errors or promise to bypass AI detectors");
    expect(instructions.length).toBeLessThanOrEqual(4000);
  });

  it("bounds long findings to fit the existing revision limit", () => {
    const instructions = naturalWritingInstructions({
      ai_reasons: Array(20).fill("a".repeat(1000)),
      suggestions: Array(20).fill("b".repeat(1000)),
    });
    expect(instructions.length).toBeLessThanOrEqual(4000);
  });
});