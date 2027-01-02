import { describe, expect, it } from "vitest";

import { buildRemainingSteps, buildRoadmap, isKeptStep } from "./roadmap";

const step = (title: string, covers: number[] = [], kind = "step") => ({
  title,
  question: "",
  objective: "",
  kind,
  covers,
});
const requirements = [
  { title: "Load the data", detail: "Reads the file." },
  { title: "Send alerts", detail: "Emails the team." },
];
const titles = (steps: { title: string }[]) => steps.map((s) => s.title);

describe("the project roadmap", () => {
  it("keeps the plan as it is when every requirement is covered, however long", () => {
    const plan = Array.from({ length: 17 }, (_, i) => step(`Step ${i}`, i === 3 ? [1, 2] : []));
    expect(titles(buildRoadmap(plan, requirements, true))).toEqual(titles(plan));
  });

  it("adds a step for a forgotten requirement before the final one", () => {
    // The explanation step can't deliver a requirement, even when it claims to.
    const plan = [step("Problem Statement", [2]), step("Get Data", [1]), step("Run It All")];
    const steps = buildRoadmap(plan, requirements, true);
    expect(titles(steps)).toEqual(["Problem Statement", "Get Data", "Send alerts", "Run It All"]);
    expect(steps[2]?.objective).toBe("Emails the team.");
  });

  it("starts with the explanation and lays out the folders once", () => {
    const plan = [step("Start"), step("Files", [], "structure"), step("Again", [], "structure")];
    const kinds = (code: boolean) => buildRoadmap(plan, [], code).map((s) => s.kind);
    expect(kinds(true)).toEqual(["overview", "structure", "step"]);
    expect(kinds(false)).toEqual(["overview", "step", "step"]);
  });

  it("re-plans only what isn't built yet, with every requirement covered", () => {
    const old = [
      { status: "confirmed", kind: "overview" },
      { status: "pending", kind: "structure" },
      { status: "generated", kind: "step" },
      { status: "pending", kind: "step" },
    ];
    expect(old.map(isKeptStep)).toEqual([true, true, true, false]);

    const steps = buildRemainingSteps([step("Get Data", [1], "overview")], requirements);
    expect(titles(steps)).toEqual(["Get Data", "Send alerts"]);
    expect(steps.every((s) => s.kind === "step")).toBe(true);
    expect(buildRemainingSteps([], [])).toEqual([]);
  });
});
