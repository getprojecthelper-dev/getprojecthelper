import { describe, test } from "vitest";
import { strict as assert } from "node:assert";
import {
  averageVivaScore,
  BLANK_VIVA_ANSWER,
  buildVivaQuestions,
  nextVivaQuestion,
  parseVivaProgress,
  VIVA_TOPICS,
  vivaRating,
  vivaStatus,
  type VivaSource,
} from "./viva";

const empty: VivaSource = {
  project: { name: "Demand Dashboard", description: null, tech_stack: null, dataset: null },
  steps: [],
  requirements: [],
  tests: [],
  experiments: [],
  risks: [],
};
const step = (id: string, status: string, extra: Partial<VivaSource["steps"][number]> = {}) => ({
  id,
  title: `Step ${id}`,
  kind: "step",
  status,
  question: `Question ${id}?`,
  objective: `Objective ${id}`,
  business_connection: null,
  insights: [],
  ...extra,
});

describe("viva questions", () => {
  test("an empty project is asked about by name and gets no invented records", () => {
    const questions = buildVivaQuestions(empty);
    assert.ok(questions.length >= 3);
    assert.ok(questions.every((q) => q.question.includes("Demand Dashboard")));
    assert.deepEqual(questions.find((q) => q.id === "problem")!.record, []);
    assert.match(questions.find((q) => q.id === "requirements")!.record[0]!, /No requirements/);
  });

  test("uses each step's own question and keeps unfinished steps apart", () => {
    const questions = buildVivaQuestions({
      ...empty,
      steps: [
        step("o", "confirmed", { kind: "overview" }),
        step("a", "confirmed"),
        step("b", "pending", { question: null }),
      ],
    });
    const byId = new Map(questions.map((q) => [q.id, q]));
    assert.ok(!byId.has("step:o"), "the overview repeats the problem question");
    assert.equal(byId.get("step:a")!.question, "Question a?");
    assert.equal(byId.get("step:a")!.topic, "build");
    assert.equal(byId.get("step:b")!.topic, "ahead");
    assert.match(byId.get("step:b")!.question, /Step b/);
  });

  test("shares note questions across finished steps and never quotes unfinished ones", () => {
    const quotes = buildVivaQuestions({
      ...empty,
      steps: [
        step("a", "confirmed", { insights: ["a1", "a2", "a3", "a4"] }),
        step("b", "confirmed", { insights: ["b1", 7, ""] }),
        step("c", "pending", { insights: ["c1"] }),
      ],
    }).flatMap((q) => q.quote ?? []);
    assert.deepEqual(quotes, ["a1", "b1", "a2", "a3"]);
  });

  test("compares steps only once two real ones are finished", () => {
    const overview = step("o", "confirmed", { kind: "overview" });
    const hardest = (steps: VivaSource["steps"]) =>
      buildVivaQuestions({ ...empty, steps }).find((q) => q.id === "hardest")?.question;
    assert.equal(hardest([overview, step("a", "confirmed")]), undefined);
    assert.match(
      hardest([overview, step("a", "confirmed"), step("b", "confirmed")])!,
      /Step a or Step b/,
    );
  });

  test("asks about the chosen dataset only with what it records", () => {
    const dataset = { name: "Favorita", bad_for: "No stock levels", common_mistakes: 5 };
    const questions = buildVivaQuestions({ ...empty, project: { ...empty.project, dataset } });
    const byId = new Map(questions.map((q) => [q.id, q]));
    assert.match(byId.get("dataset")!.question, /Favorita/);
    assert.deepEqual(byId.get("limitations")!.record, ["No stock levels"]);
    assert.ok(!byId.has("dataset-mistakes"));
  });

  test("question ids are unique and topics stay in order", () => {
    const questions = buildVivaQuestions({
      ...empty,
      project: { ...empty.project, tech_stack: [1, "", "Python"] },
      steps: Array.from({ length: 9 }, (_, i) =>
        step(String(i), i < 5 ? "confirmed" : "pending", { insights: ["x"] }),
      ),
    });
    assert.equal(new Set(questions.map((q) => q.id)).size, questions.length);
    const order = VIVA_TOPICS.map((t) => t.value);
    const seen = questions.map((q) => order.indexOf(q.topic));
    assert.deepEqual(
      seen,
      [...seen].sort((a, b) => a - b),
    );
  });

  test("the next question skips ready ones, wraps, and ends when all are ready", () => {
    const questions = buildVivaQuestions(empty);
    const ready = { ...BLANK_VIVA_ANSWER, rating: "ready" as const };
    const last = questions[questions.length - 1]!.id;
    assert.equal(nextVivaQuestion(questions, {}, null), questions[0]!.id);
    assert.equal(
      nextVivaQuestion(questions, { [questions[0]!.id]: ready }, last),
      questions[1]!.id,
    );
    const all = Object.fromEntries(questions.map((q) => [q.id, ready]));
    assert.equal(nextVivaQuestion(questions, all, last), null);
  });

  test("damaged saved progress is dropped instead of breaking the page", () => {
    assert.deepEqual(parseVivaProgress("{oops"), {});
    assert.deepEqual(parseVivaProgress("[1]"), {});
    assert.deepEqual(parseVivaProgress('{"a":{"text":5,"rating":"x"},"b":null}'), {
      a: BLANK_VIVA_ANSWER,
    });
    const saved = parseVivaProgress(
      '{"a":{"text":"t","rating":"ready","review":{"score":99,"gaps":[1,"g"]},"modelAnswer":"m"}}',
    )["a"]!;
    assert.equal(saved.review!.score, 10);
    assert.deepEqual(saved.review!.gaps, ["g"]);
    assert.equal(saved.modelAnswer, "m");
  });

  test("marks questions unseen, viewed, attempted or needing improvement", () => {
    const answer = (change: object) => ({ ...BLANK_VIVA_ANSWER, ...change });
    assert.equal(vivaStatus(undefined), "unseen");
    assert.equal(vivaStatus(undefined, true), "viewed");
    assert.equal(vivaStatus(answer({ viewed: true, text: "  " })), "viewed");
    assert.equal(vivaStatus(answer({ viewed: true, text: "My answer" })), "attempted");
    assert.equal(vivaStatus(answer({ rating: "ready" })), "attempted");
    assert.equal(vivaStatus(answer({ rating: "again", text: "My answer" })), "improve");
  });

  test("averages only scored answers, and seven or more counts as ready", () => {
    const questions = buildVivaQuestions(empty);
    const scored = (score: number) => ({
      ...BLANK_VIVA_ANSWER,
      review: { score, verdict: "", strengths: [], gaps: [], answered: "" },
    });
    assert.equal(averageVivaScore(questions, {}), null);
    assert.equal(
      averageVivaScore(questions, {
        [questions[0]!.id]: scored(0),
        [questions[1]!.id]: scored(7),
        [questions[2]!.id]: BLANK_VIVA_ANSWER,
      }),
      3.5,
    );
    assert.equal(vivaRating(6), "again");
    assert.equal(vivaRating(7), "ready");
  });
});
