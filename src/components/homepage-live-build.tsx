import "./homepage-live-build.css";

import { Link } from "@tanstack/react-router";
import { ArrowRight, Check, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";

type Tok = [kind: "kw" | "fn" | "str" | "num" | "com" | "tx", text: string];

type LiveIdea = {
  /** Domain shown in the dropdown above the preview. */
  domain: string;
  label: string;
  idea: string;
  repo: string;
  plan: string[];
  file?: string;
  code?: string[];
};

const IDEAS: LiveIdea[] = [
  {
    domain: "Operations & supply chain",
    label: "Supply chain risk simulation",
    idea: "multi-echelon supply chain risk simulation and disruption planning",
    repo: "supply-chain-risk",
    file: "src/simulation/scenarios.py",
    code: [
      "import numpy as np",
      "",
      "rng = np.random.default_rng(42)",
      "delays = rng.lognormal(mean=1.0, sigma=0.4, size=1000)",
      "arrival = shipment_dates[:, None] + delays",
      "shortfalls = np.maximum(demand - available_stock, 0)",
      "risk = np.mean(shortfalls > 0, axis=0)",
    ],
    plan: [
      "Map suppliers, warehouses and retail demand",
      "Prepare shipment and inventory history",
      "Model uncertain lead times and disruptions",
      "Simulate inventory shortfalls across scenarios",
      "Compare mitigation and safety stock policies",
      "Document risk metrics and assumptions",
      "Prepare the project for GitHub",
    ],
  },
  {
    domain: "AI & language models",
    label: "Retrieval evaluation platform",
    idea: "build a retrieval-augmented generation evaluation platform with source attribution",
    repo: "retrieval-evaluation",
    file: "src/evaluation/metrics.py",
    code: [
      "def recall_at_k(retrieved, relevant, k):",
      "    if not relevant:",
      "        return 0.0",
      "    hits = set(retrieved[:k]) & set(relevant)",
      "    return len(hits) / len(set(relevant))",
      "",
      "scores = [recall_at_k(r, g, 5) for r, g in queries]",
      "mean_recall = sum(scores) / len(scores)",
    ],
    plan: [
      "Define retrieval quality and citation metrics",
      "Prepare documents and labelled query sets",
      "Index document chunks and embeddings",
      "Compare retrieval and reranking strategies",
      "Build an evaluation dashboard",
      "Document results and limitations",
      "Prepare the project for GitHub",
    ],
  },
  {
    domain: "Data analytics",
    label: "Demand forecasting",
    idea: "probabilistic demand forecasting with inventory optimization",
    repo: "demand-inventory",
    file: "src/forecasting/pipeline.py",
    code: [
      "import pandas as pd",
      "",
      'sales = pd.read_parquet("data/store_sales.parquet")',
      "forecasts = forecast_by_location(sales)",
      "scenarios = sample_demand(forecasts)",
      "plan = optimize_replenishment(",
      "    scenarios, warehouse_capacity, service_targets",
      ")",
    ],
    plan: [
      "Map stores, warehouses and inventory flows",
      "Prepare sales and stock history",
      "Forecast demand with uncertainty intervals",
      "Model replenishment and capacity constraints",
      "Compare stock allocation scenarios",
      "Document forecast and inventory results",
      "Prepare the project for GitHub",
    ],
  },
  {
    domain: "Energy & sustainability",
    label: "Energy grid forecasting",
    idea: "energy grid load forecasting with renewable generation and storage optimization",
    repo: "grid-load-storage",
    file: "src/optimization/dispatch.py",
    code: [
      "import cvxpy as cp",
      "",
      "charge = cp.Variable(hours, nonneg=True)",
      "discharge = cp.Variable(hours, nonneg=True)",
      "state = cp.Variable(hours + 1)",
      "constraints = storage_constraints(",
      "    state, charge, discharge, capacity",
      ")",
      "problem = cp.Problem(cp.Minimize(grid_cost), constraints)",
    ],
    plan: [
      "Align load, weather and generation data",
      "Forecast grid demand by time period",
      "Estimate renewable generation scenarios",
      "Model battery capacity and charge limits",
      "Optimize storage dispatch under constraints",
      "Compare scenarios and document results",
      "Prepare the project for GitHub",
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
  const elapsed = useRef(0);
  // Once a visitor picks a domain, stop rotating to other projects.
  const pinned = useRef(false);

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
      elapsed.current += TICK;
      if (elapsed.current >= LOOP) {
        elapsed.current = 0;
        if (!pinned.current) setIdea((index) => (index + 1) % IDEAS.length);
      }
      setT(elapsed.current);
    }, TICK);
    return () => {
      window.clearInterval(timer);
      observer.disconnect();
    };
  }, []);

  const demo = IDEAS[idea]!;
  const scene = ENDS.findIndex((end) => t < end);
  const work = span(t, 0, WORK_END);
  const secs = Math.round(work * FINAL_SECONDS);
  const clock = `${String(Math.floor(secs / 60)).padStart(2, "0")}:${String(secs % 60).padStart(2, "0")}`;

  const typed = demo.idea.slice(0, Math.floor(span(t, 200, 1900) * demo.idea.length));
  const planDone = Math.floor(span(t, ENDS[0]!, ENDS[1]! - 300) * (demo.plan.length + 0.99));
  const code: Tok[][] = demo.code
    ? demo.code.map((line): Tok[] => [["tx", line]])
    : codeFor(demo.repo);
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
          <span className="live-build__clock" aria-label={`Build time ${clock}`}>
            {clock}
          </span>
        </div>

        <div className="live-build__selector">
          <label className="live-build__domain">
            <span className="sr-only">Domain</span>
            <select
              value={idea}
              aria-label="Choose a domain"
              onChange={(e) => {
                pinned.current = true;
                elapsed.current = 0;
                setT(reduced.current ? LOOP - 100 : 0);
                setIdea(Number(e.target.value));
              }}
            >
              {IDEAS.map((item, i) => (
                <option key={item.domain} value={i}>
                  {item.domain}
                </option>
              ))}
            </select>
          </label>
          <strong>{demo.label}</strong>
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
              <p className="live-build__kicker live-build__mono">
                {demo.repo}/{demo.file ?? "src/train.py"}
              </p>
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
            Usually takes <s>{Math.round(HOURS * work)} h</s>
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
            aria-label="Replay the project preview"
            onClick={() => {
              elapsed.current = 0;
              setT(reduced.current ? LOOP - 100 : 0);
            }}
          >
            <RotateCcw className="size-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
