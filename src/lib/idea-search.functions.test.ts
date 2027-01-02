import { beforeEach, describe, expect, it, vi } from "vitest";

const { generateJson, ideaSearchAccess } = vi.hoisted(() => ({
  generateJson: vi.fn(),
  ideaSearchAccess: vi.fn(),
}));
vi.mock("@/lib/idea-pass.server", () => ({ ideaSearchAccess }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({ inputValidator: () => ({ handler: (handler: unknown) => handler }) }),
}));
vi.mock("@tanstack/react-start/server", () => ({ getRequestHeader: () => "test-visitor" }));
vi.mock("@/lib/ai.server", () => ({ generateJson, obj: (value: unknown) => value, str: {} }));

import { suggestIdeasForSearch } from "./idea-search.functions";

const search = (exclude: string[] = []) =>
  (suggestIdeasForSearch as unknown as (input: object) => Promise<{ ideas: { title: string }[]; needsCheck: boolean }>)(
    { data: { query: "transport", exclude } },
  );

beforeEach(() => {
  generateJson.mockReset();
  ideaSearchAccess.mockReset();
  ideaSearchAccess.mockResolvedValue(true);
  generateJson.mockResolvedValue({ ideas: [
    { title: "Bus Delay Map" }, { title: "Bus Delay Tracker" }, { title: "Cycling Safety Planner" },
  ] });
});

describe("homepage project suggestions", () => {
  it("excludes previous suggestions and renamed versions", async () => {
    const result = await search(["Bus Delay Map"]);
    expect(result.ideas.map((idea) => idea.title)).toEqual(["Cycling Safety Planner"]);
    expect(generateJson.mock.calls[0]?.[0].input).toContain("Already shown (do not repeat or reword): Bus Delay Map");
  });

  it("generates again for the same query rather than reusing a shared result", async () => {
    await search();
    generateJson.mockResolvedValueOnce({ ideas: [{ title: "Accessible Station Guide" }] });
    expect((await search()).ideas).toEqual([{ title: "Accessible Station Guide" }]);
    expect(generateJson).toHaveBeenCalledTimes(2);
  });

  it("makes no AI call until the visitor has passed the human check", async () => {
    ideaSearchAccess.mockResolvedValue(false);
    expect(await search()).toEqual({ ideas: [], limited: false, needsCheck: true });
    expect(generateJson).not.toHaveBeenCalled();
  });
});
