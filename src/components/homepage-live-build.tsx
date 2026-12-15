import "./homepage-live-build.css";

import { Link } from "@tanstack/react-router";
import { ArrowRight, Check, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";

type Tok = [kind: "kw" | "fn" | "str" | "num" | "com" | "tx", text: string];

const IDEAS = [
  {
    label: "Churn predictor",
    idea: "churn predictor with a dashboard",
    repo: "churn-predictor",
    plan: [
      "Predict which telecom customers will cancel next month",
      "Telco Customer Churn, 7,043 rows, 21 columns",
      "3 papers on churn prediction with tree models",
      "data/ notebooks/ src/ app/ docs/",
      "14 files: cleaning, training, Streamlit dashboard",
      "Synopsis, report, paper, literature review, README",
      "Pushed to github.com/you/churn-predictor",
    ],
  },
  {
    label: "Fake news detector",
    idea: "fake news detector with a dashboard",
    repo: "fake-news-nlp",
    plan: [
      "Flag news articles likely to be false",
      "LIAR, 12,836 labelled statements",
      "3 papers on fake news detection with NLP",
      "data/ notebooks/ src/ api/ docs/",
      "11 files: text cleaning, TF-IDF model, Flask API",
      "Synopsis, report, paper, literature review, README",
      "Pushed to github.com/you/fake-news-nlp",
    ],
  },
  {
    label: "Resume screener",
    idea: "resume screener with a dashboard",
    repo: "resume-screener",
    plan: [
      "Rank resumes against a job description",
      "Resume and job description pairs from your upload",
      "2 papers on resume matching with embeddings",
      "data/ src/ web/ docs/",
      "12 files: parsing, scoring, React results page",
      "README, project report, portfolio write-up",
      "Pushed to github.com/you/resume-screener",
    ],
  },
];

const codeFor = (repo: string): Tok[][] => [
  [["com", "# train the model"]],
  [
    ["kw", "import "],
    ["tx", "pandas "],
    ["kw", "as "],
    ["tx", "pd"],
  ],
  [
    ["tx", "df = pd."],
    ["fn", "read_csv"],
    ["tx", "("],
    ["str", `"data/${repo}.csv"`],
    ["tx", ")"],
  ],
  [
    ["tx", "X, y = "],
    ["fn", "split_features"],
    ["tx", "(df)"],
  ],
  [
    ["tx", "model = "],
    ["fn", "RandomForestClassifier"],
    ["tx", "(n_estimators="],
    ["num", "200"],
    ["tx", ")"],
  ],
  [
    ["tx", "model."],
    ["fn", "fit"],
    ["tx", "(X, y)"],
  ],
  [
    ["fn", "print"],
    ["tx", "("],
    ["str", '"accuracy:"'],
    ["tx", ", model."],
    ["fn", "score"],
    ["tx", "(X, y))"],
  ],
];

const STEPS = ["Idea", "Roadmap", "Code", "Docs", "Ready"];
const DOCS = ["Synopsis", "Project report", "Research paper", "Literature review", "README.md"];
const YOU_GET = [
  ["Roadmap", "problem, datasets, papers", "blue"],
  ["Code", "folders and working files", "purple"],
  ["Documents", "report, synopsis, paper", "yellow"],
  ["GitHub", "README and one-click push", "green"],
] as const;

// Scene boundaries in ms; the build loops every LOOP ms.
const ENDS = [2200, 5500, 10000, 13000, 17000];
const LOOP = ENDS[4]!;
const WORK_END = ENDS[3]!;
const TICK = 100;
const HOURS = 50;
const MINUTES = 15;
const FINAL_SECONDS = 892;

const span = (t: number, a: number, b: number) => Math.max(0, Math.min(1, (t - a) / (b - a)));

export function HomepageLiveBuild({ signedIn }: { signedIn: boolean }) {
  const [t, setT] = useState(0);
  const [idea, setIdea] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const reduced = useRef(false);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      reduced.current = true;
      setT(LOOP - 100);
      return;
    }
    let visible = true;
    const observer = new IntersectionObserver(([entry]) => {
      visible = Boolean(entry?.isIntersecting);
    });
    if (rootRef.current) observer.observe(rootRef.current);
    const timer = window.setInterval(() => {
      if (!visible || document.hidden) return;
      setT((value) => (value + TICK) % LOOP);
    }, TICK);
    return () => {
      window.clearInterval(timer);
      observer.disconnect();
    };
  }, []);

  const restart = (next: number) => {
    setIdea(next);
    setT(reduced.current ? LOOP - 100 : 0);
  };

  const demo = IDEAS[idea]!;
  const scene = ENDS.findIndex((end) => t < end);
  const work = span(t, 0, WORK_END);
  const secs = Math.round(work * FINAL_SECONDS);
  const clock = `${String(Math.floor(secs / 60)).padStart(2, "0")}:${String(secs % 60).padStart(2, "0")}`;

  const typed = demo.idea.slice(0, Math.floor(span(t, 200, 1900) * demo.idea.length));
  const planDone = Math.floor(span(t, ENDS[0]!, ENDS[1]! - 300) * (demo.plan.length + 0.99));
  const code = codeFor(demo.repo);
  const totalChars = code.reduce(
    (n, line) => n + line.reduce((m, [, text]) => m + text.length, 0),
    0,
  );
  let charsLeft = Math.floor(span(t, ENDS[1]! + 100, ENDS[2]! - 400) * totalChars);

  return (
    <div className="live-build" ref={rootRef}>
      <span className="live-build__blob live-build__blob--blue" aria-hidden="true" />
      <span className="live-build__blob live-build__blob--green" aria-hidden="true" />
      <span className="live-build__blob live-build__blob--yellow" aria-hidden="true" />
      <span className="live-build__blob live-build__blob--red" aria-hidden="true" />

      <div className="live-build__glass">
        <div className="live-build__top">
          <span className="live-build__dots" aria-hidden="true">
            <i /> <i /> <i />
          </span>
          <span className="live-build__clock" aria-label={`Build time ${clock}`}>
            ⏱ {clock}
          </span>
        </div>

        <div className="live-build__ideas" role="group" aria-label="Sample project">
          {IDEAS.map((item, i) => (
            <button
              key={item.label}
              type="button"
              aria-pressed={i === idea}
              className={i === idea ? "is-active" : undefined}
              onClick={() => restart(i)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <ol className="live-build__steps" aria-hidden="true">
          {STEPS.map((step, i) => (
            <li
              key={step}
              className={i < scene ? "is-done" : i === scene ? "is-current" : undefined}
            >
              <span />
              {step}
            </li>
          ))}
        </ol>

        <div className="live-build__stage" aria-hidden="true">
          {scene === 0 && (
            <div className="live-build__scene" key="idea">
              <p className="live-build__kicker">What do you want to build?</p>
              <div className="live-build__input">
                {typed}
                <span className="live-build__caret" />
              </div>
              <p className="live-build__kicker live-build__kicker--spaced">You will get</p>
              <div className="live-build__get">
                {YOU_GET.map(([title, text, tone]) => (
                  <div key={title} className={`live-build__get-card live-build__get-card--${tone}`}>
                    <strong>{title}</strong> {text}
                  </div>
                ))}
              </div>
            </div>
          )}

          {scene === 1 && (
            <div className="live-build__scene" key="plan">
              <p className="live-build__kicker">Your roadmap</p>
              <ul className="live-build__plan">
                {demo.plan.map((row, i) => (
                  <li
                    key={row}
                    className={i < planDone ? "is-done" : i === planDone ? "is-current" : undefined}
                  >
                    <span>{i < planDone ? <Check className="size-3" strokeWidth={3} /> : "·"}</span>
                    {row}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {scene === 2 && (
            <div className="live-build__scene" key="code">
              <p className="live-build__kicker live-build__mono">{demo.repo}/src/train.py</p>
              <pre className="live-build__code">
                {code.map((line, i) => (
                  <span key={i} className="live-build__line">
                    <span className="live-build__ln">{i + 1}</span>
                    {line.map(([kind, text], j) => {
                      const part = text.slice(0, Math.max(0, charsLeft));
                      charsLeft -= text.length;
                      return (
                        <span key={j} className={`tk-${kind}`}>
                          {part}
                        </span>
                      );
                    })}
                  </span>
                ))}
              </pre>
            </div>
          )}

          {scene === 3 && (
            <div className="live-build__scene" key="docs">
              <p className="live-build__kicker">Writing your documents</p>
              <ul className="live-build__docs">
                {DOCS.map((doc, i) => {
                  const g = span(t, ENDS[2]! + 100 + i * 500, ENDS[2]! + 800 + i * 500);
                  return (
                    <li key={doc}>
                      <span>{doc}</span>
                      <span className="live-build__bar">
                        <span
                          className={g >= 1 ? "is-done" : undefined}
                          style={{ width: `${g * 100}%` } as CSSProperties}
                        />
                      </span>
                      <span className="live-build__pct">
                        {g >= 1 ? "✓" : g > 0 ? `${Math.round(g * 100)}%` : ""}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {scene === 4 && (
            <div className="live-build__scene live-build__ready" key="ready">
              <span className="live-build__ready-badge">
                <Check className="size-6" strokeWidth={3} />
              </span>
              <p>Project ready</p>
              <p className="live-build__mono">github.com/you/{demo.repo}</p>
            </div>
          )}
        </div>

        <div className="live-build__totals">
          <span>
            By hand <s>{Math.round(HOURS * work)} h</s>
          </span>
          <span>
            With GetProjectHelper <strong>{Math.round(MINUTES * work)} min</strong>
          </span>
        </div>

        <div className="live-build__actions">
          <Link
            to={signedIn ? "/new-project" : "/auth"}
            search={signedIn ? {} : { mode: "signup" as const }}
            className="live-build__cta"
          >
            Build mine <ArrowRight className="size-4" />
          </Link>
          <button
            type="button"
            className="live-build__replay"
            aria-label="Replay the build"
            onClick={() => restart(idea)}
          >
            <RotateCcw className="size-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
