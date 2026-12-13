import { useEffect, useState } from "react";
import { Check, Download, FileText, Sparkles } from "lucide-react";

/**
 * Sign-in hook: one looping story of the product. An idea is typed, the roadmap
 * appears, code is written, documents are generated and the project is ready,
 * while a clock shows it all happening in minutes.
 */
const IDEA = "Customer churn early-warning dashboard";
const STEPS = [
  "Problem statement",
  "Project setup",
  "Load the data",
  "Train churn model",
  "Build the dashboard",
];
const CODE = [
  "import pandas as pd",
  "from sklearn.ensemble import RandomForestClassifier",
  "",
  'df = pd.read_csv("data/raw/churn.csv")',
  'X, y = df.drop(columns="churn"), df["churn"]',
  "model = RandomForestClassifier().fit(X, y)",
  'df["risk"] = model.predict_proba(X)[:, 1]',
];
/** Minimal Python colouring for the demo; works on partly typed lines too. */
const PY_TOKEN =
  /("[^"]*"?|\x27[^\x27]*\x27?)|\b(import|from|as|for|in|if|else|def|return|class)\b|\b(\d+)\b|\b([A-Za-z_]\w*)(?=\()|\b(pd|df|model|X|y)\b|([=[\](),.:])/g;
const PY_CLASSES = ["tk-str", "tk-kw", "tk-num", "tk-fn", "tk-var", "tk-punc"];

function highlightPython(text: string) {
  const out: React.ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(PY_TOKEN)) {
    const start = match.index ?? 0;
    if (start > last) out.push(text.slice(last, start));
    const group = match.slice(1).findIndex((value) => value !== undefined);
    out.push(
      <span key={start} className={PY_CLASSES[group]}>
        {match[0]}
      </span>,
    );
    last = start + match[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const DOC_PAGES = [
  { title: "README", lines: [60, 95, 88, 0, 45, 92, 80, 70], heads: [0, 4] },
  { title: "Project report", lines: [55, 96, 90, 84, 0, 40, 94, 76], heads: [0, 5] },
  { title: "Viva Q&A", lines: [70, 92, 0, 64, 90, 0, 58, 86], heads: [0, 3, 6] },
];
const DOCS = ["README.md", "Project report", "Viva questions & answers"];

const SCENES = [
  { key: "idea", label: "Idea", end: 2600 },
  { key: "plan", label: "Roadmap", end: 5200 },
  { key: "code", label: "Code", end: 9400 },
  { key: "docs", label: "Docs", end: 11800 },
  { key: "ready", label: "Ready", end: 15500 },
] as const;
const WORK_END = SCENES[3].end;
const LOOP = SCENES[4].end;
const FINAL_SECONDS = 4 * 60 + 12;

function sceneAt(t: number) {
  const index = SCENES.findIndex((s) => t < s.end);
  return index === -1 ? SCENES.length - 1 : index;
}
const progress = (t: number, from: number, to: number) =>
  Math.min(1, Math.max(0, (t - from) / (to - from)));

export function AuthJourneyPreview() {
  const [t, setT] = useState(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setT(LOOP - 1);
      return;
    }
    const start = performance.now();
    const timer = window.setInterval(() => setT((performance.now() - start) % LOOP), 50);
    return () => window.clearInterval(timer);
  }, []);

  const scene = sceneAt(t);
  const seconds = Math.round(progress(t, 0, WORK_END) * FINAL_SECONDS);
  const clock = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
  const ready = scene === 4;

  const ideaChars = Math.floor(progress(t, 200, 1900) * IDEA.length);
  const stepsShown = Math.floor(progress(t, 2700, 5000) * STEPS.length);
  const codeChars = Math.floor(progress(t, 5300, 9200) * CODE.join("\n").length);
  const docsRaw = progress(t, 9600, 11600) * DOCS.length;
  const docsDone = Math.floor(docsRaw);
  const docProgress = docsRaw - docsDone;
  const activeDoc = DOC_PAGES[Math.min(docsDone, DOCS.length - 1)]!;
  const overall = progress(t, 0, WORK_END);

  let remaining = codeChars;

  return (
    <div className="auth-journey" aria-hidden="true">
      <div className="auth-journey__bar">
        <ol className="auth-journey__track">
          {SCENES.map((s, i) => (
            <li
              key={s.key}
              className={i < scene ? "is-done" : i === scene ? "is-active" : undefined}
            >
              <span className="auth-journey__pip">
                {i < scene ? <Check className="size-2.5" strokeWidth={3} /> : i + 1}
              </span>
              {s.label}
            </li>
          ))}
        </ol>
        <span className={`auth-journey__clock ${ready ? "is-ready" : ""}`}>{clock}</span>
      </div>
      <div className={`auth-journey__overall ${ready ? "is-ready" : ""}`}>
        <span style={{ transform: `scaleX(${overall})` }} />
      </div>
      {scene > 0 && (
        <p className="auth-journey__project">
          <span className="auth-journey__project-dot" /> {IDEA}
        </p>
      )}

      <div className="auth-journey__stage" key={scene}>
        {scene === 0 && (
          <div className="auth-journey__idea">
            <p className="auth-journey__kicker">What do you want to build?</p>
            <div className="auth-journey__input">
              {IDEA.slice(0, ideaChars)}
              <span className="auth-journey__cursor" />
            </div>
            <span className={`auth-journey__cta ${ideaChars >= IDEA.length ? "is-pressed" : ""}`}>
              <Sparkles className="size-3" /> Plan it
            </span>
          </div>
        )}

        {scene === 1 && (
          <div>
            <p className="auth-journey__kicker">Your roadmap · 10 steps</p>
            <ol className="auth-journey__steps">
              {STEPS.slice(0, stepsShown + 1).map((step, i) => (
                <li key={step} className="auth-journey__pop">
                  <span className="auth-journey__num">{String(i + 1).padStart(2, "0")}</span>
                  {step}
                </li>
              ))}
            </ol>
          </div>
        )}

        {scene === 2 && (
          <div>
            <p className="auth-journey__kicker">notebooks / 02_train_model.ipynb</p>
            <pre className="auth-journey__code">
              {CODE.map((line, i) => {
                const part = line.slice(0, Math.max(0, remaining));
                const typing = remaining >= 0 && remaining <= line.length;
                remaining -= line.length + 1;
                return (
                  <span key={i} className="block">
                    <span className="auth-journey__ln">{i + 1}</span>
                    {highlightPython(part)}
                    {typing && <span className="auth-journey__cursor" />}
                    {"\n"}
                  </span>
                );
              })}
            </pre>
          </div>
        )}

        {scene === 3 && (
          <div className="auth-journey__docs-scene">
            <ul className="auth-journey__docs">
              {DOCS.map((doc, i) => (
                <li
                  key={doc}
                  className={i < docsDone ? "is-done" : i === docsDone ? "is-active" : ""}
                >
                  <FileText className="size-3.5 shrink-0" />
                  <span className="min-w-0 flex-1 truncate">{doc}</span>
                  {i < docsDone ? (
                    <Check className="size-3 shrink-0 text-[#16a34a]" strokeWidth={3} />
                  ) : null}
                  {i === docsDone && (
                    <span className="auth-journey__doc-bar">
                      <span style={{ transform: `scaleX(${docProgress})` }} />
                    </span>
                  )}
                </li>
              ))}
            </ul>
            <div className="auth-journey__page" key={activeDoc.title}>
              <p className="auth-journey__page-title">{activeDoc.title}</p>
              {activeDoc.lines.map((width, i) => {
                const shown =
                  i / activeDoc.lines.length < (docsDone >= DOCS.length ? 1 : docProgress);
                return (
                  <span
                    key={i}
                    className={`auth-journey__page-line ${activeDoc.heads.includes(i) ? "is-head" : ""} ${shown ? "is-shown" : ""}`}
                    style={{ width: `${width}%` }}
                  />
                );
              })}
            </div>
          </div>
        )}

        {scene === 4 && (
          <div className="auth-journey__ready">
            <span className="auth-journey__badge">
              <Check className="size-5" strokeWidth={3} />
            </span>
            <p className="auth-journey__ready-title">Your project is ready</p>
            <p className="auth-journey__ready-sub">
              Built end to end in {clock.replace(":", "m ")}s
            </p>
            <div className="auth-journey__stats">
              <span>
                <strong>10</strong> steps
              </span>
              <span>
                <strong>14</strong> files
              </span>
              <span>
                <strong>3</strong> documents
              </span>
            </div>
            <span className="auth-journey__download">
              <Download className="size-3.5" /> Download project ZIP
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
