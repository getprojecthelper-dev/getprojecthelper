/** Turns a planned project into its steps and makes sure no requirement is forgotten. */

export interface PlannedRequirement {
  /** 2-5 plain words, so it can become a step's title. */
  title: string;
  /** What must exist or work for this to be done. */
  detail: string;
}

export interface PlannedStep {
  title: string;
  question: string;
  objective: string;
  kind: string;
  /** Numbers of the requirements this step delivers, counted from 1. */
  covers?: number[];
}

export interface RoadmapStep {
  title: string;
  question: string;
  objective: string;
  kind: "overview" | "structure" | "step";
}

/** Far above what a real project needs; it only stops a runaway reply. */
const MAX_STEPS = 24;

export const ROADMAP_RULES =
  "WORK IN TWO PASSES. FIRST fill `requirements`: list everything the finished project must do or contain, taken from the student's own idea, the description, the tech stack, the dataset and, when given, the parts of the job description this project can really show. Write one requirement per real outcome, in order, and invent nothing the project doesn't ask for. THEN plan `sections` so a student who finishes every step has the complete, working project, from the first setup to the final result they can show. There is NO standard number of steps: a small project may need 5 and a large one 18. Let the requirements decide. Give a requirement its own section when it is a separate piece of work, and join small ones that are built together. Never add a step just to reach a number, and never drop or squeeze in a requirement to keep the list short. In `covers`, list the numbers of the requirements (the first is 1) that the section delivers; every requirement must appear in at least one section after the first. `objective` says concretely what gets made in that step, naming the requirement. Include checking that the project really works, and end with the step that brings everything together for the student to run, show or hand in.";

export function buildRoadmap(
  sections: PlannedStep[],
  requirements: PlannedRequirement[],
  buildsCode: boolean,
): RoadmapStep[] {
  const kept = sections.slice(0, MAX_STEPS);
  // The first step only explains the project, so it can't deliver anything.
  const covered = new Set(kept.slice(1).flatMap((step) => step.covers ?? []));
  const missed = requirements
    .filter((requirement, index) => requirement.title.trim() && !covered.has(index + 1))
    .map(({ title, detail }): PlannedStep => ({
      title: title.trim(),
      question: "What does this part of the project need to do?",
      objective: detail,
      kind: "step",
    }));
  // The last step brings everything together, so forgotten parts go before it.
  const end = kept.length > 2 ? kept.length - 1 : kept.length;
  const steps = [...kept.slice(0, end), ...missed, ...kept.slice(end)];

  // Only one step may lay out the folders, so the file tree is never made twice.
  let structureUsed = false;
  return steps.map(({ title, question, objective, kind }, index) => {
    if (index === 0 || kind === "overview") return { title, question, objective, kind: "overview" };
    if (kind === "structure" && buildsCode && !structureUsed) {
      structureUsed = true;
      return { title, question, objective, kind: "structure" };
    }
    return { title, question, objective, kind: "step" };
  });
}

/** Steps a new plan must not touch: anything already made, plus the explanation and the folders. */
export const isKeptStep = (step: { status: string; kind: string }) =>
  step.status !== "pending" || step.kind !== "step";

/** The steps that replace the unbuilt ones in a project that has already started. */
export function buildRemainingSteps(
  sections: PlannedStep[],
  requirements: PlannedRequirement[],
): RoadmapStep[] {
  // Stands in for the steps being kept, so the first new one isn't read as the explanation.
  const kept: PlannedStep = { title: "", question: "", objective: "", kind: "overview" };
  return buildRoadmap([kept, ...sections], requirements, false)
    .slice(1)
    .map((step) => ({ ...step, kind: "step" }));
}
