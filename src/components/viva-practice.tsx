import "@/components/mentor.css";
import "@/components/viva-practice.css";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Check, Loader2, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import mentorMark from "@/assets/mentor-mark.webp";
import { withMeter } from "@/components/credit-meter";
import { cn } from "@/lib/utils";
import {
  averageVivaScore,
  BLANK_VIVA_ANSWER,
  nextVivaQuestion,
  parseVivaProgress,
  VIVA_TOPICS,
  vivaRating,
  vivaStatus,
  type VivaAnswer,
  type VivaProgress,
  type VivaQuestion,
  type VivaStatus,
} from "@/lib/viva";
import { reviewVivaAnswer } from "@/lib/viva.functions";

const storageKey = (projectId: string) => `viva-practice:${projectId}`;

const STATUS_LABELS: Record<VivaStatus, string> = {
  attempted: "Attempted",
  viewed: "Viewed, not answered",
  improve: "Needs improvement",
  unseen: "Not opened yet",
};
const LEGEND = ["attempted", "viewed", "improve"] as const;

function StatusMark({ status, number }: { status: VivaStatus; number?: number }) {
  return (
    <span className={cn("viva-mark", `is-${status}`)} aria-hidden="true">
      {status === "attempted" ? <Check /> : status === "improve" ? "!" : number}
    </span>
  );
}

function readProgress(projectId: string): VivaProgress {
  try {
    return parseVivaProgress(localStorage.getItem(storageKey(projectId)));
  } catch {
    return {};
  }
}

/** Answers and ratings, kept in this browser so practising never touches the project itself. */
function useVivaProgress(projectId: string) {
  const [progress, setProgress] = useState<VivaProgress>(() => readProgress(projectId));
  const [saved, setSaved] = useState(true);
  // A score can arrive after more typing, so every change starts from the newest progress.
  const latest = useRef(progress);

  const save = (next: VivaProgress) => {
    latest.current = next;
    setProgress(next);
    try {
      localStorage.setItem(storageKey(projectId), JSON.stringify(next));
      setSaved(true);
    } catch {
      setSaved(false);
    }
  };
  const patch = (id: string, change: Partial<VivaAnswer>) =>
    save({
      ...latest.current,
      [id]: { ...(latest.current[id] ?? BLANK_VIVA_ANSWER), ...change },
    });
  return { progress, save, patch, saved };
}

export function VivaPractice({
  projectId,
  projectName,
  questions,
}: {
  projectId: string;
  projectName: string;
  questions: VivaQuestion[];
}) {
  const { progress, save, patch, saved } = useVivaProgress(projectId);
  const queryClient = useQueryClient();
  const review = useServerFn(reviewVivaAnswer);
  const [currentId, setCurrentId] = useState(() => nextVivaQuestion(questions, progress, null));
  const [showRecord, setShowRecord] = useState(false);
  const [showAnswer, setShowAnswer] = useState(false);
  const [pending, setPending] = useState<{ id: string; kind: "score" | "answer" } | null>(null);
  const [problem, setProblem] = useState<{ id: string; message: string } | null>(null);
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const listRef = useRef<HTMLElement | null>(null);
  const moved = useRef(false);

  const current = questions.find((question) => question.id === currentId);
  const answer = (current && progress[current.id]) ?? BLANK_VIVA_ANSWER;
  const scored = answer.review;
  const unchanged = scored !== null && scored.answered === answer.text.trim();
  const working = pending?.id === current?.id ? pending?.kind : undefined;
  const average = averageVivaScore(questions, progress);
  const statuses = new Map(
    questions.map((question) => [
      question.id,
      vivaStatus(progress[question.id], question.id === currentId),
    ]),
  );
  const answered = questions.filter((question) =>
    ["attempted", "improve"].includes(statuses.get(question.id)!),
  ).length;
  const topics = useMemo(
    () =>
      VIVA_TOPICS.map((topic) => ({
        ...topic,
        questions: questions.filter((question) => question.topic === topic.value),
      })).filter((topic) => topic.questions.length),
    [questions],
  );

  // Keep the open question near the top of the list, so the ones after it can be read.
  useEffect(() => {
    const list = listRef.current;
    const item = list?.querySelector("[aria-current]");
    if (!list || !item) return;
    list.scrollTop += item.getBoundingClientRect().top - list.getBoundingClientRect().top - 40;
  }, [currentId]);

  // After moving on, start the reader at the new question rather than where the old one ended.
  useEffect(() => {
    if (!moved.current) return;
    headingRef.current?.focus({ preventScroll: true });
    headingRef.current?.scrollIntoView({ block: "center" });
  }, [currentId]);

  const open = (id: string | null) => {
    moved.current = true;
    if (current) patch(current.id, { viewed: true });
    setShowRecord(false);
    setShowAnswer(false);
    setProblem(null);
    setCurrentId(id);
  };

  const next = () => open(nextVivaQuestion(questions, progress, currentId));

  /** Scores the written answer, or with none just fetches a model answer. */
  const ask = async (kind: "score" | "answer") => {
    if (!current || pending) return;
    const { id, question, quote, record } = current;
    setPending({ id, kind });
    setProblem(null);
    try {
      const result = await withMeter(
        "viva_review",
        review,
      )({
        data: {
          projectId,
          question,
          quote: quote ?? "",
          record,
          answer: kind === "score" ? answer.text.trim() : "",
        },
      });
      patch(
        id,
        result.review
          ? {
              review: result.review,
              rating: vivaRating(result.review.score),
              modelAnswer: result.modelAnswer,
            }
          : { modelAnswer: result.modelAnswer },
      );
      if (kind === "answer") setShowAnswer(true);
    } catch (error) {
      setProblem({
        id,
        message:
          error instanceof Error ? error.message : "The examiner couldn't reply. Please try again.",
      });
    } finally {
      setPending(null);
      void queryClient.invalidateQueries({ queryKey: ["credits"] });
    }
  };

  const restart = () => {
    save(
      Object.fromEntries(
        Object.entries(progress).map(([id, entry]) => [
          id,
          { ...entry, rating: null, review: null, viewed: false },
        ]),
      ),
    );
    open(questions[0]?.id ?? null);
  };

  return (
    <div className="mentor-screen viva">
      <div className="viva__inner">
        <header className="viva__header">
          <div>
            <h1>{projectName}</h1>
            <p>Rehearse your viva with questions about this project</p>
          </div>
          <div className="viva__score">
            <p>
              <span>
                <strong>{answered}</strong> of {questions.length} answered
              </span>
              {average === null ? null : (
                <span>
                  Average <strong>{average}</strong>/10
                </span>
              )}
            </p>
            <span className="viva__marks" aria-hidden="true">
              {questions.map((question) => (
                <span
                  key={question.id}
                  className={cn(
                    `is-${statuses.get(question.id)}`,
                    question.id === currentId && "is-current",
                  )}
                />
              ))}
            </span>
          </div>
        </header>

        <div className="viva__layout">
          {current ? (
            <section key={current.id} className="viva-card" aria-labelledby="viva-question">
              <div className="viva-card__ask">
                <img src={mentorMark} alt="" width={512} height={512} />
                <div>
                  <p>
                    Question {questions.indexOf(current) + 1} of {questions.length}
                    {current.step ? <span>Step: {current.step}</span> : null}
                  </p>
                  <h2 id="viva-question" ref={headingRef} tabIndex={-1}>
                    {current.question}
                  </h2>
                  {current.quote ? <blockquote>{current.quote}</blockquote> : null}
                </div>
              </div>

              <div className="viva-card__answer">
                <label htmlFor="viva-answer">Your answer</label>
                <textarea
                  id="viva-answer"
                  rows={6}
                  maxLength={6000}
                  value={answer.text}
                  onChange={(event) => patch(current.id, { text: event.target.value })}
                  placeholder="Say it out loud first, then write the main points"
                />
                <p className="viva-card__note" role={saved ? undefined : "alert"}>
                  {saved
                    ? "Saved in this browser only. Scoring and new answers use AI credits."
                    : "This browser isn’t saving answers. Copy anything you want to keep."}
                </p>

                {problem?.id === current.id ? (
                  <p className="viva-card__problem" role="alert">
                    {problem.message}
                  </p>
                ) : null}

                {scored ? (
                  <div className="viva-result" role="status">
                    <p className="viva-result__score">
                      <strong>{scored.score}</strong>/10
                    </p>
                    <div>
                      <p className="viva-result__verdict">{scored.verdict}</p>
                      {scored.strengths.length ? (
                        <>
                          <h3>What worked</h3>
                          <ul>
                            {scored.strengths.map((point) => (
                              <li key={point}>{point}</li>
                            ))}
                          </ul>
                        </>
                      ) : null}
                      {scored.gaps.length ? (
                        <>
                          <h3>What to add</h3>
                          <ul>
                            {scored.gaps.map((point) => (
                              <li key={point}>{point}</li>
                            ))}
                          </ul>
                        </>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                <div className="viva-card__reveals">
                  <button
                    type="button"
                    className="viva-card__reveal"
                    aria-expanded={showAnswer && answer.modelAnswer !== null}
                    disabled={pending !== null}
                    onClick={() =>
                      answer.modelAnswer === null
                        ? void ask("answer")
                        : setShowAnswer((value) => !value)
                    }
                  >
                    {working === "answer"
                      ? "Writing an answer"
                      : showAnswer && answer.modelAnswer !== null
                        ? "Hide answer"
                        : "Show answer"}
                  </button>
                  <button
                    type="button"
                    className="viva-card__reveal"
                    aria-expanded={showRecord}
                    onClick={() => setShowRecord((value) => !value)}
                  >
                    {showRecord ? "Hide what your project says" : "Check against your project"}
                  </button>
                </div>
                {showAnswer && answer.modelAnswer !== null ? (
                  <div className="viva-card__record">
                    <h3>A strong answer</h3>
                    <p>{answer.modelAnswer}</p>
                  </div>
                ) : null}
                {showRecord ? (
                  <div className="viva-card__record">
                    <h3>What your project says</h3>
                    {current.record.length ? (
                      current.record.map((line) => <p key={line}>{line}</p>)
                    ) : (
                      <p>
                        Your project doesn’t record this yet, so the answer has to come from you.
                      </p>
                    )}
                  </div>
                ) : null}
              </div>

              <div className="viva-card__actions">
                {unchanged ? (
                  <button type="button" className="viva-button viva-button--primary" onClick={next}>
                    Next question
                    <ArrowRight aria-hidden="true" />
                  </button>
                ) : (
                  <>
                    <button type="button" className="viva-button" onClick={next}>
                      {scored ? "Next question" : "Skip for now"}
                    </button>
                    <button
                      type="button"
                      className="viva-button viva-button--primary"
                      disabled={!answer.text.trim() || pending !== null}
                      onClick={() => void ask("score")}
                    >
                      {working === "score" ? (
                        <Loader2 className="animate-spin" aria-hidden="true" />
                      ) : null}
                      {working === "score"
                        ? "Scoring your answer"
                        : scored
                          ? "Score again"
                          : "Score my answer"}
                    </button>
                  </>
                )}
              </div>
            </section>
          ) : (
            <section className="viva-card viva-card--done">
              <img src={mentorMark} alt="" width={512} height={512} />
              <h2 ref={headingRef} tabIndex={-1}>
                You’re ready for all {questions.length} questions
              </h2>
              <p>
                {average === null ? null : `Your average is ${average} out of 10. `}
                Go round once more without your notes, or open any question to change your answer.
              </p>
              <button type="button" className="viva-button viva-button--primary" onClick={restart}>
                <RotateCcw aria-hidden="true" />
                Go round again
              </button>
            </section>
          )}

          <aside className="viva-side">
            <ul className="viva-legend">
              {LEGEND.map((status) => (
                <li key={status}>
                  <StatusMark status={status} />
                  {STATUS_LABELS[status]}
                </li>
              ))}
            </ul>
            <nav ref={listRef} className="viva-list" aria-label="Viva questions">
              {topics.map((topic) => (
                <div key={topic.value}>
                  <h2>{topic.label}</h2>
                  <ul>
                    {topic.questions.map((question) => {
                      const status = statuses.get(question.id)!;
                      const score = progress[question.id]?.review?.score;
                      return (
                        <li key={question.id}>
                          <button
                            type="button"
                            className={cn(question.id === currentId && "is-current")}
                            aria-current={question.id === currentId ? "true" : undefined}
                            onClick={() => open(question.id)}
                          >
                            <StatusMark status={status} number={questions.indexOf(question) + 1} />
                            <span className="viva-list__text">
                              <span className="viva-list__question">
                                {question.quote
                                  ? `Why it matters: ${question.quote}`
                                  : question.question}
                              </span>
                              {score === undefined ? null : (
                                <span className="viva-list__score">Scored {score}/10</span>
                              )}
                              <span className="sr-only">. {STATUS_LABELS[status]}</span>
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </nav>
          </aside>
        </div>
      </div>
    </div>
  );
}
