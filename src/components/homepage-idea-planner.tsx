import { ArrowRight } from "lucide-react";
import { useState } from "react";
import { Link } from "@tanstack/react-router";

const suggestions = [
  "Multi-Echelon Demand Forecasting",
  "Real-Time Fraud Risk Intelligence",
  "Renewable Grid Load Forecasting",
  "Agentic Research Assistant",
];
const sampleOutlines: Record<string, string[]> = {
  "Multi-Echelon Demand Forecasting": [
    "Define which products and stores need demand forecasts.",
    "Prepare historical sales, promotions and stock data.",
    "Train a forecasting model and build an inventory dashboard.",
    "Compare forecasts with held-out sales and measure error.",
    "Document the forecast results and reorder recommendations.",
  ],
  "Real-Time Fraud Risk Intelligence": [
    "Define suspicious transaction patterns and review needs.",
    "Prepare anonymised transactions and relevant features.",
    "Build a risk model and a dashboard for reviewing alerts.",
    "Evaluate precision, recall and false positives on test data.",
    "Document model limitations and the alert review workflow.",
  ],
  "Renewable Grid Load Forecasting": [
    "Define the energy demand forecasting horizon and users.",
    "Prepare time-series demand and weather data.",
    "Build a forecasting model and visualise expected demand.",
    "Test forecasts against historical periods and a baseline.",
    "Document accuracy and practical energy planning insights.",
  ],
  "Agentic Research Assistant": [
    "Define the study tasks and supported learning materials.",
    "Set up document ingestion and a searchable index.",
    "Build a question-answering interface with source references.",
    "Test answers against source material and missing information.",
    "Document setup, example questions and limitations.",
  ],
};
const stepExplanations = [
  "Clarify who the project is for, the problem it solves, and what success looks like.",
  "Choose the tools and organize the files needed to get started.",
  "Build the main features in small, practical steps.",
  "Try the key flows, check the results, and fix issues.",
  "Prepare setup instructions and explain how the finished project works.",
];

function buildSteps(idea: string) {
  const subject = idea.trim() || "your project";
  return [
    ["Problem and scope", "define the need and goals for " + subject, "Step 1"],
    ["Project setup", "plan folders, files and dependencies", "Step 2"],
    ["Build", "implement the project features", "Step 3"],
    ["Validate", "review the project and check key flows", "Step 4"],
    ["Document", "prepare setup, usage and project outcomes", "Step 5"],
  ];
}

/** A sample roadmap preview; it does not generate or save a project until the visitor starts one. */
export function HomepageIdeaPlanner({ signedIn }: { signedIn: boolean }) {
  const [idea, setIdea] = useState("");
  const [plannedIdea, setPlannedIdea] = useState("");
  const [activeStep, setActiveStep] = useState<number | null>(null);
  const steps = buildSteps(plannedIdea);

  const plan = () => {
    const nextIdea = idea.trim();
    if (!nextIdea) return;
    setPlannedIdea(nextIdea);
    setActiveStep(null);
  };

  return (
    <section
      className="homepage-idea-planner mx-auto mt-9 w-full max-w-2xl text-left lg:mt-0"
      aria-label="Preview a sample project roadmap"
    >
      <div className="homepage-idea-planner__card">
        <p className="homepage-idea-planner__eyebrow">A SAMPLE PROJECT OUTLINE</p>
        <h2 className="font-display text-2xl font-semibold leading-tight tracking-[-0.035em] sm:text-3xl">
          Preview your next steps.
        </h2>
        <p className="homepage-idea-planner__intro">
          Add a project idea to see a sample outline. Start a project to create your own workspace.
        </p>

        <form
          className="homepage-idea-planner__field"
          onSubmit={(event) => {
            event.preventDefault();
            plan();
          }}
        >
          <input
            value={idea}
            onChange={(event) => setIdea(event.target.value)}
            aria-label="Your project idea"
            placeholder="e.g. Expense tracker app"
          />
          <button type="submit" disabled={!idea.trim()}>
            Preview
          </button>
        </form>

        <div className="flex flex-wrap gap-2" aria-label="Example project ideas">
          {suggestions.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              className="homepage-idea-planner__chip"
                    onClick={() => { setIdea(suggestion); setPlannedIdea(suggestion); setActiveStep(null); }}
            >
              {suggestion}
            </button>
          ))}
        </div>

        {plannedIdea ? (
          <>
            <p className="homepage-idea-planner__preview-label">Sample outline for {plannedIdea}</p>
            <ol className="mt-3 grid gap-2" aria-live="polite">
              {steps.map(([title, detail], index) => (
                <li key={title}>
                  <button
                    type="button"
                    className={"homepage-idea-planner__step" + (activeStep === index ? " is-active" : "")}
                    aria-expanded={activeStep === index}
                    aria-controls={"roadmap-step-" + index}
                    onClick={() => setActiveStep(activeStep === index ? null : index)}
                  >
                    <span className="homepage-idea-planner__number">{index + 1}</span>
                    <span className="min-w-0 flex-1">
                      <strong>{title}</strong>
                      <span>{detail}</span>
                    </span>
                    <span className="shrink-0 text-xs text-[#56708f]">Step {index + 1}</span>
                  </button>
                  {activeStep === index ? (
                    <p className="homepage-idea-planner__step-extra" id={"roadmap-step-" + index}>
                      {sampleOutlines[plannedIdea]?.[index] ?? stepExplanations[index]}
                    </p>
                  ) : null}
                </li>
              ))}
            </ol>
          </>
        ) : (
          <div className="homepage-idea-planner__empty" aria-live="polite">
            Your sample outline will appear here after you enter an idea and select Preview.
          </div>
        )}

        <div className="mt-4 flex items-center justify-between gap-4 border-t border-[#dfe7f1] pt-3">
          <span className="text-xs text-[#526985]">A starting outline, ready to make your own.</span>
          {signedIn ? (
            <Link to="/new-project" search={{ idea: idea.trim() }} className="homepage-idea-planner__continue">
              Build it <ArrowRight className="size-3.5" />
            </Link>
          ) : (
            <Link to="/auth" search={{ mode: "signup" }} className="homepage-idea-planner__continue">
              Build it <ArrowRight className="size-3.5" />
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}
