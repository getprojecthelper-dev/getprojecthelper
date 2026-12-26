/**
 * Viva rehearsal: likely examiner questions, written only from what the
 * project actually records. Pure logic, so it costs no AI credits.
 */

export const VIVA_TOPICS = [
  { value: "decisions", label: "Your decisions" },
  { value: "build", label: "What you built" },
  { value: "proof", label: "Proof it works" },
  { value: "limits", label: "Limits and risks" },
  { value: "ahead", label: "Steps still to come" },
] as const;

export type VivaTopic = (typeof VIVA_TOPICS)[number]["value"];

export interface VivaQuestion {
  /** Stable across visits, so saved answers find their question again. */
  id: string;
  topic: VivaTopic;
  question: string;
  /** A line from the project's own notes that the question is about. */
  quote?: string;
  /** The build step this comes from. */
  step?: string;
  /** What the project records about this, shown for checking an answer. */
  record: string[];
}

export interface VivaStep {
  id: string;
  title: string;
  kind: string;
  status: string;
  question: string | null;
  objective: string | null;
  business_connection: string | null;
  insights: unknown;
}

export interface VivaSource {
  project: {
    name: string;
    description: string | null;
    tech_stack: unknown;
    dataset: unknown;
  };
  steps: VivaStep[];
  requirements: { id: string; title: string; acceptance_criteria: string | null }[];
  tests: {
    title: string;
    status: string;
    requirement_id: string | null;
    actual_result: string | null;
  }[];
  experiments: { id: string; name: string; metrics: string | null; results: string | null }[];
  risks: { id: string; title: string; description: string | null; mitigation: string | null }[];
}

const MAX_NOTE_QUESTIONS = 4;
const MAX_REQUIREMENT_QUESTIONS = 3;
const MAX_EXPERIMENT_QUESTIONS = 2;
const MAX_RISK_QUESTIONS = 2;

const present = (...values: unknown[]) =>
  values
    .map((value) => (typeof value === "string" ? value.trim() : ""))
    .filter((value) => value !== "");

const strings = (value: unknown) => (Array.isArray(value) ? present(...value) : []);

/** "Python, pandas and Plotly" */
const listed = (items: string[], joiner = "and") =>
  items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} ${joiner} ${items.at(-1)}`;

const count = (total: number, noun: string) => `${total} ${noun}${total === 1 ? "" : "s"}`;

function datasetNotes(value: unknown) {
  const record =
    value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  const [name] = present(record["name"]);
  if (!name) return null;
  return {
    name,
    strengths: present(record["good_for"]),
    limits: present(record["bad_for"]),
    mistakes: present(record["common_mistakes"]),
  };
}

export function buildVivaQuestions(source: VivaSource): VivaQuestion[] {
  const { project, steps, requirements, tests, experiments, risks } = source;
  const tools = strings(project.tech_stack);
  const dataset = datasetNotes(project.dataset);
  const finished = steps.filter((step) => step.status === "confirmed");
  const unfinished = steps.filter((step) => step.status !== "confirmed");
  const overview = steps.find((step) => step.kind === "overview");
  const questions: VivaQuestion[] = [];

  // Your decisions
  questions.push({
    id: "problem",
    topic: "decisions",
    question: `What problem does ${project.name} solve, and who would use it?`,
    record: present(project.description, overview?.objective, overview?.business_connection),
  });
  if (dataset) {
    questions.push({
      id: "dataset",
      topic: "decisions",
      question: `Why is ${dataset.name} the right data for this project?`,
      record: dataset.strengths,
    });
  }
  if (tools.length) {
    questions.push({
      id: "tools",
      topic: "decisions",
      question: `What does each of these do in your project: ${listed(tools)}?`,
      record: steps
        .filter((step) =>
          tools.some((tool) => step.objective?.toLowerCase().includes(tool.toLowerCase())),
        )
        .map((step) => `${step.title}: ${step.objective}`),
    });
  }

  // What you built. The overview step asks the same thing as the first question.
  for (const step of finished) {
    if (step === overview) continue;
    questions.push({
      id: `step:${step.id}`,
      topic: "build",
      question:
        present(step.question)[0] ?? `What did you do in “${step.title}”, and why that way?`,
      step: step.title,
      record: present(step.objective, step.business_connection),
    });
  }
  // One note from every finished step before a second from any, so no step crowds the rest out.
  const notes = finished
    .flatMap((step) =>
      strings(step.insights).map((quote, index) => ({
        id: `note:${step.id}:${index}`,
        step,
        quote,
        index,
      })),
    )
    .sort((a, b) => a.index - b.index)
    .slice(0, MAX_NOTE_QUESTIONS);
  for (const note of notes) {
    questions.push({
      id: note.id,
      topic: "build",
      question: "Your project notes say this. Why does it matter?",
      quote: note.quote,
      step: note.step.title,
      record: present(note.step.objective, note.step.business_connection),
    });
  }
  // Comparing steps only makes sense once there are two that involved real work.
  const built = finished.filter((step) => step !== overview);
  if (built.length > 1) {
    questions.push({
      id: "hardest",
      topic: "build",
      question: `Which was hardest to get right, ${listed(
        built.map((step) => step.title),
        "or",
      )}, and how did you solve it?`,
      record: built.flatMap((step) =>
        present(step.objective).map((objective) => `${step.title}: ${objective}`),
      ),
    });
  }

  // Proof it works
  for (const requirement of requirements.slice(0, MAX_REQUIREMENT_QUESTIONS)) {
    questions.push({
      id: `requirement:${requirement.id}`,
      topic: "proof",
      question: `How can you show that your project meets “${requirement.title}”?`,
      record: [
        ...present(requirement.acceptance_criteria),
        ...tests
          .filter((test) => test.requirement_id === requirement.id)
          .map((test) => `${test.title}: ${test.actual_result?.trim() || test.status}`),
      ],
    });
  }
  for (const experiment of experiments.slice(0, MAX_EXPERIMENT_QUESTIONS)) {
    questions.push({
      id: `experiment:${experiment.id}`,
      topic: "proof",
      question: `What does “${experiment.name}” show, and would you trust the result?`,
      record: present(experiment.metrics, experiment.results),
    });
  }
  if (!requirements.length && !experiments.length) {
    questions.push({
      id: "requirements",
      topic: "proof",
      question: `How do you know ${project.name} works?`,
      record: [
        tests.length
          ? `${count(tests.length, "test")} recorded, ${tests.filter((test) => test.status === "passed").length} passed`
          : "No requirements or tests are recorded yet, so an examiner will press on this",
      ],
    });
  }

  // Limits and risks
  if (dataset?.mistakes.length) {
    questions.push({
      id: "dataset-mistakes",
      topic: "limits",
      question: `What is easy to get wrong with ${dataset.name}, and how do you avoid it?`,
      record: dataset.mistakes,
    });
  }
  for (const risk of risks.slice(0, MAX_RISK_QUESTIONS)) {
    questions.push({
      id: `risk:${risk.id}`,
      topic: "limits",
      question: `What did you do about this risk: “${risk.title}”?`,
      record: present(risk.description, risk.mitigation),
    });
  }
  questions.push(
    dataset?.limits.length
      ? {
          id: "limitations",
          topic: "limits",
          question: `What can ${dataset.name} not tell you?`,
          record: dataset.limits,
        }
      : {
          id: "limitations",
          topic: "limits",
          question: `What are the main limitations of ${project.name}?`,
          record: risks.length
            ? [`Risks you recorded: ${risks.map((r) => r.title).join(", ")}`]
            : [],
        },
  );

  // Steps still to come: worth thinking about early, and kept apart from finished work.
  for (const step of unfinished) {
    if (step === overview) continue;
    questions.push({
      id: `step:${step.id}`,
      topic: "ahead",
      question: present(step.question)[0] ?? `How will you approach “${step.title}”?`,
      step: step.title,
      record: present(step.objective),
    });
  }
  if (!unfinished.length) {
    questions.push({
      id: "more-time",
      topic: "limits",
      question: `What would you add to ${project.name} next, and why?`,
      record: [],
    });
  }

  return questions;
}

/** From this score up, an answer counts as ready. */
export const VIVA_READY_SCORE = 7;

export interface VivaReview {
  /** Whole number from 0 to 10. */
  score: number;
  verdict: string;
  strengths: string[];
  gaps: string[];
  /** The exact text that was scored, to tell when it has been edited since. */
  answered: string;
}

export interface VivaAnswer {
  text: string;
  rating: "ready" | "again" | null;
  review: VivaReview | null;
  /** Kept once written, so showing it again never costs credits. */
  modelAnswer: string | null;
  /** The question has been opened, answered or not. */
  viewed: boolean;
}

export type VivaStatus = "unseen" | "viewed" | "attempted" | "improve";

export type VivaProgress = Record<string, VivaAnswer>;

export const BLANK_VIVA_ANSWER: VivaAnswer = {
  text: "",
  rating: null,
  review: null,
  modelAnswer: null,
  viewed: false,
};

/** Where a question stands. A low score stays "improve" until the answer is scored again. */
export function vivaStatus(answer: VivaAnswer | undefined, open = false): VivaStatus {
  if (answer?.rating === "again") return "improve";
  if (answer?.rating === "ready" || answer?.text.trim()) return "attempted";
  return open || answer?.viewed ? "viewed" : "unseen";
}

export const clampVivaScore = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value)
    ? Math.min(10, Math.max(0, Math.round(value)))
    : 0;

export const vivaRating = (score: number) => (score >= VIVA_READY_SCORE ? "ready" : "again");

/** Mean of the scored answers to one decimal place, or null before any are scored. */
export function averageVivaScore(questions: VivaQuestion[], progress: VivaProgress): number | null {
  const scores = questions.flatMap((question) => progress[question.id]?.review?.score ?? []);
  if (!scores.length) return null;
  return Math.round((scores.reduce((sum, score) => sum + score, 0) / scores.length) * 10) / 10;
}

function parseReview(value: unknown): VivaReview | null {
  if (!value || typeof value !== "object") return null;
  const { score, verdict, strengths, gaps, answered } = value as Record<string, unknown>;
  if (typeof score !== "number") return null;
  return {
    score: clampVivaScore(score),
    verdict: typeof verdict === "string" ? verdict : "",
    strengths: strings(strengths),
    gaps: strings(gaps),
    answered: typeof answered === "string" ? answered : "",
  };
}

/** Reads saved progress, dropping anything that is not in the expected shape. */
export function parseVivaProgress(raw: string | null): VivaProgress {
  if (!raw) return {};
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    const progress: VivaProgress = {};
    for (const [id, entry] of Object.entries(value)) {
      if (!entry || typeof entry !== "object") continue;
      const { text, rating, review, modelAnswer, viewed } = entry as Record<string, unknown>;
      progress[id] = {
        text: typeof text === "string" ? text : "",
        rating: rating === "ready" || rating === "again" ? rating : null,
        review: parseReview(review),
        modelAnswer: typeof modelAnswer === "string" && modelAnswer ? modelAnswer : null,
        viewed: viewed === true,
      };
    }
    return progress;
  } catch {
    return {};
  }
}

/** The next question to practise after `currentId`, wrapping round; null when all are ready. */
export function nextVivaQuestion(
  questions: VivaQuestion[],
  progress: VivaProgress,
  currentId: string | null,
): string | null {
  const start = questions.findIndex((question) => question.id === currentId);
  for (let offset = 1; offset <= questions.length; offset += 1) {
    const question = questions[(start + offset) % questions.length];
    if (question && progress[question.id]?.rating !== "ready") return question.id;
  }
  return null;
}
