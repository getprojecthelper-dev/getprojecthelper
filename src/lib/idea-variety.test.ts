import { afterEach, describe, expect, it, vi } from "vitest";

import {
  HISTORY_LIMIT,
  SETTINGS,
  pickFresh,
  rememberIdeas,
  shownIdeas,
  varietyBrief,
} from "./idea-variety";

const ideas = (...titles: string[]) => titles.map((title) => ({ title }));

afterEach(() => vi.unstubAllGlobals());

describe("project idea variety", () => {
  it("drops ideas that were shown before or that the student already has", () => {
    const fresh = pickFresh(
      ideas("Retail Sales Forecasting Dashboard", "Bus Delay Map", "Flood Alert Planner"),
      ["Retail Demand Forecasting Dashboard"],
      2,
    );
    expect(fresh).toEqual(ideas("Bus Delay Map", "Flood Alert Planner"));
  });

  it("does not fill a narrow topic with renamed versions of earlier ideas", () => {
    const fresh = pickFresh(
      ideas("Churn Risk Explorer", "Churn Risk Letters"),
      ["churn risk explorer"],
      4,
    );
    expect(fresh).toEqual([]);
  });

  it("filters punctuation changes and duplicates within a new batch", () => {
    expect(pickFresh(ideas("Bus-delay map!", "Flood Alert Planner", "Flood Alert Planner"), ["Bus Delay Map"], 4))
      .toEqual(ideas("Flood Alert Planner"));
  });

  it("changes the brief each time and only sets the scene when no topic was given", () => {
    const open = varietyBrief(false, 6, () => 0);
    expect(open).toContain(SETTINGS[0]);
    expect(varietyBrief(false, 6, () => 0.9)).not.toBe(open);
    const topic = varietyBrief(true, 6, () => 0);
    expect(topic).toContain("Stay on the student's topic");
    expect(topic).not.toContain(SETTINGS[0]);
  });

  it("remembers the newest ideas for each student and field", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
    });
    const titles = Array.from({ length: HISTORY_LIMIT + 5 }, (_, index) => `Idea ${index}`);
    rememberIdeas("u1", "it", titles);
    rememberIdeas("u1", "it", ["Newest"]);
    expect(shownIdeas("u1", "it")).toHaveLength(HISTORY_LIMIT);
    expect(shownIdeas("u1", "it").at(-1)).toBe("Newest");
    expect(shownIdeas("u2", "it")).toEqual([]);
    expect(shownIdeas("u1", "software")).toEqual([]);
  });

  it("still works when browser storage is blocked", () => {
    expect(() => rememberIdeas("u1", "it", ["A"])).not.toThrow();
    expect(shownIdeas("u1", "it")).toEqual([]);
  });
});
