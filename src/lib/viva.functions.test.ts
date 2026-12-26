import { beforeEach, describe, expect, it, vi } from "vitest";

const { generateJson, buildProjectContext } = vi.hoisted(() => ({
  generateJson: vi.fn(),
  buildProjectContext: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({
    middleware: () => ({ inputValidator: () => ({ handler: (handler: unknown) => handler }) }),
  }),
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/mentor.server", () => ({ buildProjectContext }));
vi.mock("@/lib/ai.server", () => ({
  generateJson,
  obj: (properties: unknown) => ({ properties }),
  str: {},
  strArray: {},
}));

import { reviewVivaAnswer, type VivaReviewResult } from "./viva.functions";

const handler = reviewVivaAnswer as unknown as (input: {
  data: Record<string, unknown>;
  context: { userId: string; supabase: unknown };
}) => Promise<VivaReviewResult>;
const run = (answer: string) =>
  handler({
    data: { projectId: "p1", question: "Why this data?", quote: "", record: ["Note A"], answer },
    context: { userId: "u1", supabase: {} },
  });

beforeEach(() => {
  vi.clearAllMocks();
  buildProjectContext.mockResolvedValue("PROJECT: Demo");
});

describe("viva answer review", () => {
  it("scores an answer against the project and keeps the score within 0 to 10", async () => {
    generateJson.mockResolvedValue({
      score: 14,
      verdict: "Specific",
      strengths: ["a", "b", "c"],
      gaps: [],
      model_answer: "Because",
    });
    const result = await run("My answer");
    expect(result.review).toMatchObject({
      score: 10,
      strengths: ["a", "b"],
      answered: "My answer",
    });
    expect(result.modelAnswer).toBe("Because");
    const request = generateJson.mock.calls[0]![0];
    expect(request.input).toContain("PROJECT: Demo");
    expect(request.input).toContain("Note A");
    expect(request.input).toContain("My answer");
    expect(request.usage).toEqual({ userId: "u1", projectId: "p1", feature: "viva_review" });
  });

  it("only writes a model answer when the student gave none", async () => {
    generateJson.mockResolvedValue({ model_answer: "Because" });
    expect(await run("")).toEqual({ review: null, modelAnswer: "Because" });
    expect(Object.keys(generateJson.mock.calls[0]![0].schema.properties)).toEqual(["model_answer"]);
  });

  it("never calls the AI for a project the user can't open", async () => {
    buildProjectContext.mockResolvedValue(null);
    await expect(run("My answer")).rejects.toThrow("Project not found.");
    expect(generateJson).not.toHaveBeenCalled();
  });

  it("hides provider detail but keeps messages meant for the student", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    generateJson.mockRejectedValueOnce(new Error("AI request failed [500]: secret detail"));
    await expect(run("x")).rejects.toThrow("The examiner couldn't reply");
    generateJson.mockRejectedValueOnce(new Error("You do not have enough AI credits left."));
    await expect(run("x")).rejects.toThrow("enough AI credits");
    log.mockRestore();
  });
});
