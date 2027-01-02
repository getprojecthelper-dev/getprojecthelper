import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  Database,
  Download,
  ExternalLink,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
  Target,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { withMeter } from "@/components/credit-meter";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/use-auth";
import {
  createGuidedProject,
  findDatasets,
  findResearchPapers,
  isDataDomain,
  suggestProjects,
  type DatasetOption,
  type ResearchPaper,
  type SuggestedProject,
} from "@/lib/builder.functions";
import { rememberIdeas, shownIdeas } from "@/lib/idea-variety";
import { domainBuildsCode } from "@/lib/domain-playbooks";
import { canContinueWithoutDataset } from "@/lib/dataset";
import { DOMAINS } from "@/lib/project-domain";
import { cn } from "@/lib/utils";

/** The ways to begin; the workspace home links straight to each one. */
const START_MODES = ["idea", "suggest", "job"] as const;
type StartMode = (typeof START_MODES)[number];

export const Route = createFileRoute("/_authenticated/new-project")({
  validateSearch: (
    search: Record<string, unknown>,
  ): { idea?: string; pick?: string; start?: StartMode } => ({
    ...(START_MODES.includes(search["start"] as StartMode)
      ? { start: search["start"] as StartMode }
      : {}),
    ...(typeof search["idea"] === "string" ? { idea: search["idea"].slice(0, 600) } : {}),
    // The router parses JSON-looking values, so a pick may arrive as an object.
    ...(typeof search["pick"] === "string"
      ? { pick: search["pick"].slice(0, 2000) }
      : search["pick"] && typeof search["pick"] === "object"
        ? { pick: JSON.stringify(search["pick"]).slice(0, 2000) }
        : {}),
  }),
  head: () => ({
    meta: [
      { title: "Start a project — GetProjectHelper" },
      {
        name: "description",
        content:
          "Describe your idea, pick a domain, choose from suggested projects and datasets, then build it section by section.",
      },
      { property: "og:title", content: "Start a project — GetProjectHelper" },
      {
        property: "og:description",
        content:
          "Guided project setup: idea, domain, suggestions, datasets and an implementation plan.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: NewProject,
});

const STEPS = ["Your idea", "Pick a project", "Research papers", "Dataset", "Finalise"];

const DIFFICULTIES = [
  { value: "easy", label: "Easy", detail: "A guided first build", level: 1 },
  { value: "intermediate", label: "Intermediate", detail: "A balanced challenge", level: 2 },
  { value: "hard", label: "Hard", detail: "A deeper technical build", level: 3 },
] as const;

// The server keeps the first 600 characters of an idea.
const IDEA_MAX = 600;

const IDEA_EXAMPLES = ["Predict customer churn", "Track campus events", "Analyse energy use"];

/** Sentence starters that help a one-line idea grow into a usable brief. */
const IDEA_PROMPTS = [
  { label: "Who it helps", starter: "It helps" },
  { label: "What it does", starter: "It should" },
  { label: "What I want to learn", starter: "I want to learn" },
];

type Difficulty = (typeof DIFFICULTIES)[number]["value"];
type CodeComplexity = "easy" | "intermediate" | "advanced";

const CODE_LEVELS: {
  value: CodeComplexity;
  label: string;
  tagline: string;
  audience: string;
  detail: string;
}[] = [
  {
    value: "easy",
    label: "Essential Level",
    tagline: "Easy to Understand · Easy to Implement · Easy to Remember",
    audience: "For students & beginners",
    detail:
      "Straightforward, readable code with simple functions, familiar syntax and basic concepts. No advanced patterns or unnecessary abstraction — important steps are explained clearly so you can understand, implement and remember the code.",
  },
  {
    value: "intermediate",
    label: "Intermediate",
    tagline: "Simple to Understand · Professional Code",
    audience: "Balanced approach",
    detail:
      "Beginner-friendly readability combined with professional practices: modular, reusable, maintainable code with proper functions, error handling and clean structure. Advanced concepts appear only when they add real value — no excessive boilerplate.",
  },
  {
    value: "advanced",
    label: "Production Level",
    tagline: "Engineering Excellence · Efficient · Maintainable",
    audience: "For experienced developers",
    detail:
      "Complete, robust, real-world solutions with appropriate architecture, validation, error handling, security and meaningful comments. Optimised where it matters — but a simple problem still gets a simple, efficient solution, never artificial length.",
  },
];

const marketLabel = (score: number) =>
  score >= 80 ? "High demand" : score >= 60 ? "Solid demand" : "Niche demand";

const marketTier = (score: number) => (score >= 80 ? "high" : score >= 60 ? "solid" : "niche");

function NewProject() {
  const { idea: initialIdea, pick: initialPick, start } = Route.useSearch();
  const navigate = useNavigate();
  const userId = useAuth().user?.id ?? "guest";
  const suggest = withMeter("suggest_projects", useServerFn(suggestProjects));
  const datasetSearch = withMeter("find_datasets", useServerFn(findDatasets));
  const paperSearch = useServerFn(findResearchPapers);
  const create = withMeter("create_project", useServerFn(createGuidedProject));

  const [step, setStep] = useState(0);
  const [mode, setMode] = useState<StartMode>(start ?? "idea");
  const [difficulty, setDifficulty] = useState<Difficulty>("intermediate");
  const [idea, setIdea] = useState(initialIdea ?? "");
  const ideaRef = useRef<HTMLTextAreaElement>(null);

  /** Fills the idea box from a chip and leaves the cursor at the end, ready to type. */
  const writeIdea = (text: string) => {
    const next = text.slice(0, IDEA_MAX);
    setIdea(next);
    requestAnimationFrame(() => {
      ideaRef.current?.focus();
      ideaRef.current?.setSelectionRange(next.length, next.length);
    });
  };

  // An idea picked from the homepage search before signing up waits in session storage.
  useEffect(() => {
    if (initialIdea) return;
    try {
      const pending = window.sessionStorage.getItem("gph:pending-idea");
      if (pending) {
        window.sessionStorage.removeItem("gph:pending-idea");
        setIdea((current) => current || pending.slice(0, 600));
      }
    } catch {
      /* storage unavailable */
    }
  }, [initialIdea]);
  const [jobDescription, setJobDescription] = useState("");
  const [skills, setSkills] = useState("");
  const [domain, setDomain] = useState("data_science");
  const [codeComplexity, setCodeComplexity] = useState<CodeComplexity>("intermediate");

  const [page, setPage] = useState(1);
  const [pages, setPages] = useState<Record<number, SuggestedProject[]>>({});
  const [chosen, setChosen] = useState<SuggestedProject | null>(null);
  const [papers, setPapers] = useState<ResearchPaper[] | null>(null);
  const [selectedPapers, setSelectedPapers] = useState<ResearchPaper[]>([]);
  const [paperPage, setPaperPage] = useState(0);

  const [datasetPages, setDatasetPages] = useState<Record<number, DatasetOption[]>>({});
  const [datasetPage, setDatasetPage] = useState(1);
  const datasets: DatasetOption[] | null = datasetPages[datasetPage] ?? null;
  const [dataset, setDataset] = useState<DatasetOption | null>(null);
  const [busy, setBusy] = useState(false);

  const needsDataset = isDataDomain(domain);
  const canSkipDataset = canContinueWithoutDataset(datasets, dataset, busy);
  const picks = pages[page] ?? [];
  const topScore = Math.max(0, ...picks.map((p) => p.market_score ?? 0));
  const topPick = picks.find((p) => p.market_score === topScore);
  const picksRef = useRef<HTMLDivElement>(null);
  // The controls sit below the cards, so bring a new set into view from its top.
  useEffect(() => {
    if (step === 1) picksRef.current?.scrollIntoView({ block: "start" });
  }, [step, page]);
  const seen = Object.values(pages)
    .flat()
    .map((p) => p.title);

  const newestPage = Math.max(0, ...Object.keys(pages).map(Number));

  const loadPage = async (target: number, force = false) => {
    if (!force && pages[target]) {
      setPage(target);
      return;
    }
    setBusy(true);
    try {
      const projects = await suggest({
        data: {
          idea: mode === "idea" ? idea : "",
          jobDescription: mode === "job" ? jobDescription.trim().slice(0, 6000) : "",
          domain,
          page: target,
          exclude: [...new Set([...shownIdeas(userId, domain), ...seen])],
          skills: mode === "suggest" ? skills : "",
          ...(mode === "suggest" ? { difficulty } : {}),
        },
      });
      rememberIdeas(
        userId,
        domain,
        projects.map((project) => project.title),
      );
      setPages((p) => (force ? { [target]: projects } : { ...p, [target]: projects }));
      setPage(target);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't load suggestions.");
    } finally {
      setBusy(false);
    }
  };

  const startSuggestions = async () => {
    if (mode === "idea" && idea.trim().length < 3) {
      toast.error("Tell us a little about the project you want to build.");
      return;
    }
    if (mode === "job" && jobDescription.trim().length < 40) {
      toast.error("Paste the full job description so we can match projects to it.");
      return;
    }
    setStep(1);
    await loadPage(1, true);
  };

  // A project picked from the homepage search skips "Your idea" and "Pick a project".
  const pickApplied = useRef(false);
  useEffect(() => {
    if (pickApplied.current) return;
    let raw = initialPick ?? null;
    try {
      const pending = window.sessionStorage.getItem("gph:pending-pick");
      if (!raw) raw = pending;
      if (pending) window.sessionStorage.removeItem("gph:pending-pick");
    } catch {
      /* storage unavailable */
    }
    if (!raw) return;
    pickApplied.current = true;
    try {
      const p = JSON.parse(raw) as {
        title?: string;
        summary?: string;
        stack?: string;
        level?: string;
        domain?: string;
      };
      if (!p.title) return;
      if (p.domain && DOMAINS.some((d) => d.value === p.domain)) setDomain(p.domain);
      setIdea(`${p.title}: ${p.summary ?? ""}`.slice(0, 600));
      pickProject({
        title: p.title.slice(0, 200),
        description: (p.summary ?? "").slice(0, 2000),
        tech_stack: (p.stack ?? "")
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean)
          .slice(0, 8),
        difficulty:
          p.level === "Beginner" ? "Easy" : p.level === "Advanced" ? "Hard" : "Intermediate",
        market_score: 0,
        market_reason: "",
        market_signals: [],
      });
    } catch {
      /* ignore a malformed pick */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPick]);

  const pickProject = (project: SuggestedProject) => {
    setChosen(project);
    // The code style follows the level the student asked for, or the project's own level.
    const level = (mode === "suggest" ? difficulty : project.difficulty).toLowerCase();
    setCodeComplexity(
      /easy|beginner/.test(level)
        ? "easy"
        : /hard|advanced/.test(level)
          ? "advanced"
          : "intermediate",
    );
    setStep(2);
    setPapers(null);
    setSelectedPapers([]);
    setPaperPage(0);
    setDatasetPages({});
    setDatasetPage(1);
    setDataset(null);
  };

  const runPaperSearch = async () => {
    if (!chosen) return;
    setBusy(true);
    try {
      const found = await paperSearch({
        data: { title: chosen.title, description: chosen.description, domain },
      });
      setPapers(found);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't find research papers.");
      setPapers([]);
    } finally {
      setBusy(false);
    }
  };

  const togglePaper = (paper: ResearchPaper) =>
    setSelectedPapers((current) =>
      current.some((p) => p.url === paper.url && p.title === paper.title)
        ? current.filter((p) => !(p.url === paper.url && p.title === paper.title))
        : [...current, paper],
    );

  const afterPapers = async () => {
    if (!chosen) return;
    if (!needsDataset) {
      setStep(4);
      return;
    }
    setStep(3);
    if (datasetPages[1]) return;
    await loadDatasetPage(1);
  };

  /** Loads a page of checked datasets once; earlier pages stay as they were. */
  const loadDatasetPage = async (target: number) => {
    if (!chosen) return;
    if (datasetPages[target]) {
      setDatasetPage(target);
      return;
    }
    setBusy(true);
    try {
      const shown = Object.values(datasetPages).flat();
      const found = await datasetSearch({
        data: {
          title: chosen.title,
          description: chosen.description,
          domain,
          page: target,
          exclude: shown.map((d) => d.url),
          excludeNames: shown.map((d) => d.name),
        },
      });
      setDatasetPages((prev) => ({ ...prev, [target]: found }));
      setDatasetPage(target);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't find datasets.");
      setDatasetPages((prev) => ({ ...prev, [target]: [] }));
      setDatasetPage(target);
    } finally {
      setBusy(false);
    }
  };

  const finalise = async () => {
    if (!chosen) return;
    setBusy(true);
    try {
      const { projectId } = await create({
        data: {
          idea: mode === "job" ? jobDescription.slice(0, 600) : idea,
          jobDescription: mode === "job" ? jobDescription.trim().slice(0, 6000) : "",
          domain,
          title: chosen.title,
          description: chosen.description,
          techStack: chosen.tech_stack,
          dataset: needsDataset ? dataset : null,
          papers: selectedPapers,
          codeComplexity,
        },
      });
      toast.success("Project created with its implementation plan.");
      void navigate({ to: "/projects/$projectId/build", params: { projectId } });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't create the project.");
    } finally {
      setBusy(false);
    }
  };

  const visibleSteps = needsDataset ? STEPS : STEPS.filter((s) => s !== "Dataset");

  return (
    <div className="workspace-home-surface landing-editorial workspace-builder min-h-[calc(100vh-7rem)] w-full">
      <main className="mx-auto w-full max-w-[76rem] px-5 py-7 sm:px-8 lg:px-10 lg:py-9">
        <header className="workspace-builder__header">
          <h1
            className={cn(
              "mt-2 font-display font-semibold leading-[1.1] tracking-[-.035em]",
              step === 1 ? "text-[clamp(1.9rem,3vw,2.5rem)]" : "text-[clamp(2.2rem,4vw,3.5rem)]",
            )}
          >
            {step === 1 ? "Pick a project to build" : "Start with your idea."}
          </h1>
          <p className="mt-3 max-w-2xl text-base leading-7 text-muted-foreground">
            {step === 1
              ? "Choose the one you’d most like to work on. Next, we’ll look for research to support it."
              : "We’ll help shape it into a project plan, then guide you through the build."}
          </p>
        </header>

        <ol className="workspace-builder__steps" aria-label="Project setup progress">
          {visibleSteps.map((s) => {
            const index = STEPS.indexOf(s);
            return (
              <li
                key={s}
                aria-current={index === step ? "step" : undefined}
                className={cn(
                  "workspace-builder__step",
                  index === step && "is-current",
                  index < step && "is-complete",
                )}
              >
                <span className="workspace-builder__step-number">
                  {index < step ? <Check aria-hidden="true" /> : String(index + 1).padStart(2, "0")}
                </span>
                <span>{s}</span>
              </li>
            );
          })}
        </ol>

        {step === 0 ? (
          <div className="workspace-builder__form panel">
            <div className="workspace-builder__form-intro">
              <h2>Where should we start?</h2>
              <p>Pick a starting point. You can refine the details in the next step.</p>
            </div>
            <div className="workspace-builder__modes" role="group" aria-label="How to start">
              {(
                [
                  {
                    id: "idea",
                    title: "I have an idea",
                    detail: "Turn a rough thought into a project.",
                  },
                  {
                    id: "suggest",
                    title: "Suggest a project",
                    detail: "Get ideas that fit your field and level.",
                  },
                  {
                    id: "job",
                    title: "From a job description",
                    detail: "Build something that proves you fit a role.",
                  },
                ] as const
              ).map((option) => (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={mode === option.id}
                  onClick={() => setMode(option.id)}
                  className={cn("workspace-builder__mode", mode === option.id && "is-active")}
                >
                  <span
                    className={`workspace-builder__mode-art workspace-builder__mode-art--${option.id}`}
                    aria-hidden="true"
                  >
                    {option.id === "idea" ? (
                      <span className="workspace-builder__idea-card-image" />
                    ) : option.id === "suggest" ? (
                      <span className="mode-art__idea-grid">
                        <i />
                        <i />
                        <i />
                        <i />
                      </span>
                    ) : (
                      <span className="mode-art__document">
                        <i />
                        <i />
                        <i />
                      </span>
                    )}
                  </span>
                  <span className="workspace-builder__mode-copy">
                    <span className="workspace-builder__mode-title">{option.title}</span>
                    <span className="workspace-builder__mode-detail">{option.detail}</span>
                  </span>
                  <span className="workspace-builder__mode-select" aria-hidden="true" />
                </button>
              ))}
            </div>

            {mode === "job" ? (
              <div className="workspace-builder__field">
                <Label htmlFor="jd">Paste the job description</Label>
                <div className="workspace-builder__composer">
                  <Textarea
                    id="jd"
                    rows={8}
                    value={jobDescription}
                    onChange={(e) => setJobDescription(e.target.value)}
                    aria-describedby="jd-hint"
                    placeholder="Paste the full posting here"
                  />
                  <div className="workspace-builder__composer-bar">
                    <p id="jd-hint">
                      Include the responsibilities, required skills and tools for the closest match.
                    </p>
                    <span className="workspace-builder__count">
                      {jobDescription.trim().length.toLocaleString("en")} characters
                    </span>
                  </div>
                </div>
              </div>
            ) : null}

            {mode === "idea" ? (
              <div className="workspace-builder__field">
                <Label htmlFor="idea">Describe what you want to build</Label>
                <div className="workspace-builder__composer">
                  <Textarea
                    id="idea"
                    ref={ideaRef}
                    rows={5}
                    maxLength={IDEA_MAX}
                    value={idea}
                    onChange={(e) => setIdea(e.target.value)}
                    placeholder="For example: a dashboard that predicts flight delays from historical data"
                  />
                  <div className="workspace-builder__composer-bar">
                    <div
                      className="workspace-builder__chips"
                      role="group"
                      aria-label={idea.trim() ? "Add detail to your idea" : "Example project ideas"}
                    >
                      <span>{idea.trim() ? "Add detail" : "Try an example"}</span>
                      {idea.trim()
                        ? IDEA_PROMPTS.map((prompt) => (
                            <button
                              key={prompt.label}
                              type="button"
                              disabled={idea.includes(prompt.starter)}
                              onClick={() => writeIdea(`${idea.trimEnd()}\n${prompt.starter} `)}
                            >
                              {idea.includes(prompt.starter) ? (
                                <Check aria-hidden="true" />
                              ) : (
                                <Plus aria-hidden="true" />
                              )}
                              {prompt.label}
                            </button>
                          ))
                        : IDEA_EXAMPLES.map((example) => (
                            <button key={example} type="button" onClick={() => writeIdea(example)}>
                              {example}
                            </button>
                          ))}
                    </div>
                    {idea.length > IDEA_MAX * 0.8 ? (
                      <span className="workspace-builder__count">
                        {idea.length}/{IDEA_MAX}
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>
            ) : null}

            <div className="workspace-builder__config">
              <section className="workspace-builder__field">
                <p id="project-domain-label" className="workspace-builder__field-label">
                  {mode === "suggest"
                    ? "Which field interests you?"
                    : "Which field does it belong to?"}
                </p>
                <div
                  className="workspace-builder__domains"
                  role="group"
                  aria-labelledby="project-domain-label"
                >
                  {DOMAINS.map((d) => (
                    <button
                      key={d.value}
                      type="button"
                      aria-pressed={domain === d.value}
                      onClick={() => setDomain(d.value)}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
                <p className="workspace-builder__hint" aria-live="polite">
                  {domain === "cybersecurity"
                    ? "Build defensively; test only systems you own or are authorized to assess."
                    : needsDataset
                      ? "You’ll also choose a dataset for this one."
                      : "No dataset needed, so you’ll go straight to the build plan."}
                </p>
              </section>

              {mode === "suggest" ? (
                <>
                  <section className="workspace-builder__field">
                    <p className="workspace-builder__field-label">How challenging should it be?</p>
                    <div
                      className="workspace-builder__difficulty-options"
                      role="group"
                      aria-label="Project difficulty"
                    >
                      {DIFFICULTIES.map((d) => (
                        <button
                          key={d.value}
                          type="button"
                          aria-pressed={difficulty === d.value}
                          onClick={() => setDifficulty(d.value)}
                          className={cn(
                            "workspace-builder__difficulty-option",
                            difficulty === d.value && "is-selected",
                          )}
                        >
                          <span className="workspace-builder__difficulty-scale" aria-hidden="true">
                            {[1, 2, 3].map((step) => (
                              <i key={step} className={step <= d.level ? "is-filled" : ""} />
                            ))}
                          </span>
                          <span className="workspace-builder__difficulty-name">{d.label}</span>
                          <span className="workspace-builder__difficulty-detail">{d.detail}</span>
                        </button>
                      ))}
                    </div>
                  </section>

                  <section className="workspace-builder__field">
                    <Label htmlFor="skills">
                      What do you already know? <span>(optional)</span>
                    </Label>
                    <div className="workspace-builder__composer is-compact">
                      <Textarea
                        id="skills"
                        value={skills}
                        onChange={(e) => setSkills(e.target.value)}
                        rows={2}
                        placeholder="Add languages, tools, or skills you want to use"
                      />
                      <div className="workspace-builder__composer-bar">
                        <div
                          className="workspace-builder__chips"
                          role="group"
                          aria-label="Suggested skills"
                        >
                          <span>Quick add</span>
                          {["Python", "SQL", "React", "Figma"].map((skill) => (
                            <button
                              key={skill}
                              type="button"
                              onClick={() =>
                                setSkills((current) => {
                                  const values = current
                                    .split(/[\n,;]/)
                                    .map((value) => value.trim())
                                    .filter(Boolean);
                                  return values.some(
                                    (value) => value.toLowerCase() === skill.toLowerCase(),
                                  )
                                    ? current
                                    : [...values, skill].join(", ");
                                })
                              }
                            >
                              <Plus aria-hidden="true" />
                              {skill}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </section>
                </>
              ) : null}
            </div>

            <div className="workspace-builder__form-footer">
              <p>
                {mode === "job"
                  ? "We’ll match project ideas to the skills and tools in the role."
                  : mode === "suggest"
                    ? "Your level and skills shape the ideas we suggest."
                    : "Next, you’ll choose from project ideas based on this."}
              </p>
              <Button
                className="workspace-builder__primary"
                disabled={busy}
                onClick={() => void startSuggestions()}
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                Suggest projects
              </Button>
            </div>
          </div>
        ) : null}

        {step === 1 ? (
          <div ref={picksRef} className="workspace-builder__picks">
            <div className="workspace-builder__picks-bar">
              <Button variant="outline" size="sm" disabled={busy} onClick={() => setStep(0)}>
                <ArrowLeft className="h-4 w-4" /> Edit your idea
              </Button>
              {picks.some((p) => p.market_score > 0) ? (
                <p>Demand scores are AI estimates, so use them as a guide.</p>
              ) : null}
              {picks.length ? (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy || newestPage >= 20}
                  onClick={() => void loadPage(newestPage + 1)}
                >
                  <RefreshCw className="h-4 w-4" /> Show 4 new ideas
                </Button>
              ) : null}
            </div>

            {busy ? (
              <p className="workspace-builder__picks-status" role="status">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                {picks.length ? "Finding 4 more projects…" : "Finding projects for you…"}
              </p>
            ) : picks.length === 0 ? (
              <div className="workspace-builder__picks-status" role="alert">
                <p>No projects were found this time.</p>
                <Button size="sm" onClick={() => void loadPage(page, true)}>
                  Try again
                </Button>
              </div>
            ) : null}

            <ul className={cn("workspace-builder__pick-list", busy && "is-loading")}>
              {picks.map((project) => {
                const score = project.market_score ?? 0;
                const isTop = topScore > 0 && project === topPick;
                return (
                  <li
                    key={project.title}
                    className={cn("workspace-builder__pick", isTop && "is-top")}
                  >
                    <div className="workspace-builder__pick-head">
                      <div className="min-w-0">
                        <p className="workspace-builder__pick-meta">
                          <span>{project.difficulty}</span>
                          {isTop ? <strong>Highest demand here</strong> : null}
                        </p>
                        <h2>{project.title}</h2>
                      </div>
                      {score > 0 ? (
                        <p className={`workspace-builder__demand is-${marketTier(score)}`}>
                          <span>
                            <strong>{score}</strong>/100
                          </span>
                          <span className="workspace-builder__demand-bar" aria-hidden="true">
                            <i style={{ width: `${score}%` }} />
                          </span>
                          <span>{marketLabel(score)}</span>
                        </p>
                      ) : null}
                    </div>
                    <p className="workspace-builder__pick-description">{project.description}</p>
                    <dl className="workspace-builder__pick-facts">
                      <div>
                        <dt>You’ll use</dt>
                        <dd>{project.tech_stack.join(", ")}</dd>
                      </div>
                      {project.market_signals?.length ? (
                        <div>
                          <dt>You’ll show</dt>
                          <dd>{project.market_signals.join(", ")}</dd>
                        </div>
                      ) : null}
                      {score > 0 && project.market_reason ? (
                        <div>
                          <dt>Why now</dt>
                          <dd className="is-reason">{project.market_reason}</dd>
                        </div>
                      ) : null}
                    </dl>
                    <Button
                      variant={isTop ? "default" : "outline"}
                      className="workspace-builder__pick-action"
                      onClick={() => pickProject(project)}
                      disabled={busy}
                      aria-label={`Choose ${project.title}`}
                    >
                      Choose this project <ArrowRight className="h-4 w-4" />
                    </Button>
                  </li>
                );
              })}
            </ul>

            <nav
              aria-label="Suggestion pages"
              hidden={!picks.length}
              className="workspace-builder__picks-nav"
            >
              <Button
                variant="outline"
                size="sm"
                disabled={busy || page === 1}
                onClick={() => void loadPage(page - 1)}
              >
                <ArrowLeft className="h-4 w-4" /> Previous
              </Button>
              {Object.keys(pages)
                .map(Number)
                .sort((a, b) => a - b)
                .map((n) => (
                  <Button
                    key={n}
                    size="sm"
                    variant={n === page ? "default" : "outline"}
                    aria-current={n === page ? "page" : undefined}
                    disabled={busy}
                    onClick={() => void loadPage(n)}
                    className="min-w-9"
                  >
                    {n}
                  </Button>
                ))}
              <Button
                size="sm"
                variant="outline"
                disabled={busy || page >= 20}
                onClick={() => void loadPage(page + 1)}
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                {pages[page + 1] ? "Next" : "None of these? Show 4 more"}
                <ArrowRight className="h-4 w-4" />
              </Button>
            </nav>
          </div>
        ) : null}

        {step === 2 && chosen ? (
          <div className="space-y-4">
            <div className="panel p-5">
              <h2 className="flex items-center gap-2 font-display text-lg">
                <BookOpen className="h-4 w-4 text-primary" /> Research papers for {chosen.title}
              </h2>
              <p className="text-sm text-muted-foreground">
                Read a couple of these before you build. Pick the ones you want saved to your
                project's research section — open-access papers can be downloaded straight away.
              </p>
            </div>

            {!busy && papers === null ? (
              <div className="panel space-y-4 p-6">
                <p className="text-sm text-muted-foreground">
                  Want us to look for relevant research papers for this project? You can also skip
                  and add references later.
                </p>
                <div className="flex flex-wrap gap-3">
                  <Button onClick={() => void runPaperSearch()}>
                    <BookOpen className="h-4 w-4" /> Find research papers
                  </Button>
                  <Button variant="outline" onClick={() => void afterPapers()}>
                    Skip for now <ArrowRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ) : null}

            {busy ? (
              <div className="panel flex items-center gap-2 p-6 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> Searching for relevant papers…
              </div>
            ) : null}

            {!busy && papers && papers.length === 0 ? (
              <div className="panel p-6 text-sm text-muted-foreground">
                We couldn't verify any papers for this idea right now. You can continue and add
                references later from the project's research section.
              </div>
            ) : null}

            {(papers ?? []).slice(paperPage * 4, paperPage * 4 + 4).map((paper) => {
              const picked = selectedPapers.some(
                (p) => p.url === paper.url && p.title === paper.title,
              );
              return (
                <button
                  key={paper.url + paper.title}
                  type="button"
                  onClick={() => togglePaper(paper)}
                  className={cn(
                    "workspace-builder__selectable panel w-full space-y-3 p-5 text-left transition-colors",
                    picked ? "is-selected" : "",
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="font-medium">{paper.title}</h3>
                    {picked ? <Check className="h-4 w-4 shrink-0 text-primary" /> : null}
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-xs">
                    {[paper.authors, paper.year, paper.venue].filter(Boolean).map((meta) => (
                      <span key={meta} className="rounded border border-border px-2 py-0.5">
                        {meta}
                      </span>
                    ))}
                    <span
                      className={cn(
                        "rounded px-2 py-0.5",
                        paper.downloadable
                          ? "bg-success/10 text-success"
                          : "bg-muted text-muted-foreground",
                      )}
                    >
                      {paper.downloadable ? "Open access" : "Paywalled / view only"}
                    </span>
                  </div>
                  <p className="text-sm text-muted-foreground">{paper.summary}</p>
                  <p className="rounded-md bg-primary/5 p-2 text-xs">
                    Why it helps: {paper.relevance}
                  </p>
                  <div className="flex flex-wrap gap-3 text-xs">
                    <a
                      href={paper.url}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="inline-flex items-center gap-1 text-primary underline"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <ExternalLink className="h-3 w-3" /> Open paper
                    </a>
                    {paper.downloadable && paper.pdf_url ? (
                      <a
                        href={paper.pdf_url}
                        target="_blank"
                        rel="noreferrer noopener"
                        download
                        className="inline-flex items-center gap-1 text-primary underline"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Download className="h-3 w-3" /> Download PDF
                      </a>
                    ) : null}
                  </div>
                </button>
              );
            })}

            {(papers?.length ?? 0) > 4 ? (
              <div className="flex items-center justify-between gap-3 text-sm">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={paperPage === 0}
                  onClick={() => setPaperPage((p) => Math.max(0, p - 1))}
                >
                  Previous
                </Button>
                <span className="text-muted-foreground">
                  Page {paperPage + 1} of {Math.ceil((papers?.length ?? 0) / 4)} ·{" "}
                  {selectedPapers.length} selected
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={paperPage >= Math.ceil((papers?.length ?? 0) / 4) - 1}
                  onClick={() =>
                    setPaperPage((p) => Math.min(Math.ceil((papers?.length ?? 0) / 4) - 1, p + 1))
                  }
                >
                  Next
                </Button>
              </div>
            ) : null}

            <div className="flex justify-between">
              <Button
                variant="ghost"
                onClick={() => setStep(Object.keys(pages).length ? 1 : 0)}
                disabled={busy}
              >
                {Object.keys(pages).length ? "Back to suggestions" : "Back to your idea"}
              </Button>
              {papers !== null ? (
                <Button onClick={() => void afterPapers()} disabled={busy}>
                  {needsDataset ? "Continue to dataset" : "Continue"}{" "}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}

        {step === 3 && chosen ? (
          <div className="space-y-4">
            <div className="panel p-5">
              <h2 className="flex items-center gap-2 font-display text-lg">
                <Database className="h-4 w-4 text-primary" /> Select a dataset for {chosen.title}
              </h2>
              <p className="text-sm text-muted-foreground">
                Found in public catalogues (Hugging Face, Zenodo, Data.gov, OpenML), and every link
                was checked to make sure the dataset is still online. Choose the one you'll work
                with.
              </p>
            </div>

            {busy ? (
              <div className="panel flex items-center gap-2 p-6 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> Searching for relevant datasets…
              </div>
            ) : null}

            {(datasets ?? []).map((d) => (
              <button
                key={d.url + d.name}
                type="button"
                onClick={() => setDataset(d)}
                className={cn(
                  "workspace-builder__selectable panel w-full space-y-3 p-5 text-left transition-colors",
                  dataset?.name === d.name ? "is-selected" : "",
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <h3 className="font-medium">{d.name}</h3>
                  <a
                    href={d.url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="text-xs text-primary underline"
                    onClick={(e) => e.stopPropagation()}
                  >
                    Open source
                  </a>
                </div>
                <div className="flex flex-wrap gap-1.5 text-xs">
                  <span className="rounded border border-border px-2 py-0.5">{d.source}</span>
                  <span className="rounded border border-border px-2 py-0.5">{d.size}</span>
                  <span className="rounded border border-border px-2 py-0.5">{d.format}</span>
                </div>
                <div className="grid gap-2 text-xs md:grid-cols-3">
                  <p className="rounded-md bg-success/10 p-2 text-success">
                    Good for: {d.good_for}
                  </p>
                  <p className="rounded-md bg-destructive/10 p-2 text-destructive">
                    Bad for: {d.bad_for}
                  </p>
                  <p className="rounded-md bg-warning/10 p-2">
                    Common mistake: {d.common_mistakes}
                  </p>
                </div>
              </button>
            ))}

            {!busy && datasets && datasets.length === 0 ? (
              <div className="panel p-6 text-sm text-muted-foreground">
                {datasetPage === 1
                  ? "Sorry, we couldn't find a live dataset for this project right now. You can continue without one and add it later."
                  : "No more datasets found for this project. Go back to an earlier page to choose one, or continue without a dataset."}
              </div>
            ) : null}

            <nav
              aria-label="Dataset pages"
              className="flex flex-wrap items-center justify-center gap-2"
            >
              <Button
                variant="outline"
                size="sm"
                disabled={busy || datasetPage === 1}
                onClick={() => void loadDatasetPage(datasetPage - 1)}
              >
                <ArrowLeft className="h-4 w-4" /> Previous
              </Button>
              {Object.keys(datasetPages)
                .map(Number)
                .sort((a, b) => a - b)
                .map((n) => (
                  <Button
                    key={n}
                    size="sm"
                    variant={n === datasetPage ? "default" : "outline"}
                    aria-current={n === datasetPage ? "page" : undefined}
                    disabled={busy}
                    onClick={() => void loadDatasetPage(n)}
                    className="min-w-9"
                  >
                    {n}
                  </Button>
                ))}
              <Button
                size="sm"
                variant="outline"
                disabled={busy || datasetPage >= 20 || (datasets !== null && datasets.length === 0)}
                onClick={() => void loadDatasetPage(datasetPage + 1)}
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                {datasetPages[datasetPage + 1] ? "Next page" : "More datasets"}
                <ArrowRight className="h-4 w-4" />
              </Button>
            </nav>

            <div className="flex justify-between">
              <Button variant="ghost" onClick={() => setStep(2)}>
                Back to papers
              </Button>
              <Button disabled={!dataset && !canSkipDataset} onClick={() => setStep(4)}>
                {dataset ? "Continue" : "Continue without a dataset"}{" "}
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        ) : null}

        {step === 4 && chosen ? (
          <div className="panel space-y-4 p-6">
            <h2 className="flex items-center gap-2 font-display text-lg">
              <Target className="h-4 w-4 text-primary" /> Finalise your project
            </h2>
            <Row label="Title" value={chosen.title} />
            <Row label="Description" value={chosen.description} />
            <Row
              label={domainBuildsCode(domain) ? "Tech stack" : "Tools & methods"}
              value={chosen.tech_stack.join(", ")}
            />
            {domainBuildsCode(domain) ? (
              <fieldset className="space-y-3 border-y border-border py-4">
                <legend className="font-medium">How should your code be written?</legend>
                <div className="grid gap-2 sm:grid-cols-3">
                  {CODE_LEVELS.map((level) => (
                    <Button
                      key={level.value}
                      type="button"
                      variant={codeComplexity === level.value ? "default" : "outline"}
                      className="h-auto min-h-24 flex-col items-start whitespace-normal p-3 text-left"
                      onClick={() => setCodeComplexity(level.value)}
                    >
                      <span className="font-semibold">{level.label}</span>
                      <span className="mt-0.5 text-[11px] font-medium opacity-70">
                        {level.audience}
                      </span>
                      <span className="mt-1 text-[11px] font-normal italic opacity-80">
                        {level.tagline}
                      </span>
                      <span className="mt-1.5 text-xs font-normal opacity-80">{level.detail}</span>
                    </Button>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">
                  This changes how the code is explained and organised, not how challenging the
                  project is.
                </p>
              </fieldset>
            ) : null}
            <Row label="Domain" value={DOMAINS.find((d) => d.value === domain)?.label ?? domain} />
            {needsDataset ? <Row label="Dataset" value={dataset?.name ?? "Not selected"} /> : null}
            <Row
              label="Research papers"
              value={
                selectedPapers.length
                  ? selectedPapers.map((p) => p.title).join("; ")
                  : "None selected"
              }
            />
            <p className="text-xs text-muted-foreground">
              Creating the project builds a 7–8 section implementation plan for this domain. Each
              section stays locked until you choose to generate it.
            </p>
            <div className="flex justify-between border-t border-border pt-4">
              <Button variant="ghost" onClick={() => setStep(needsDataset ? 3 : 2)} disabled={busy}>
                Back
              </Button>
              <Button onClick={() => void finalise()} disabled={busy}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                {busy ? "Creating…" : "Create project"}
              </Button>
            </div>
          </div>
        ) : null}
      </main>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1 border-b border-border pb-2 text-sm sm:flex-row sm:justify-between sm:gap-6">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium sm:max-w-[70%] sm:text-right">{value || "—"}</span>
    </div>
  );
}
