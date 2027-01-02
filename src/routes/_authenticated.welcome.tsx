import "@/components/workspace-home.css";
import { createFileRoute, Link, useRouterState } from "@tanstack/react-router";
import { ArrowRight, ChevronDown, ChevronRight, Github } from "lucide-react";
import { Fragment, useState, type CSSProperties } from "react";

import { MaterialIcon } from "@/components/material-icon";
import { IdeaArt, JobArt, ReadyArt, SuggestArt } from "@/components/start-art";
import { MAX_TRACK_STEPS, StepTrack } from "@/components/step-track";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { usePremadeAvailability } from "@/hooks/use-site-availability";
import { useProjectsOverview, type ProjectOverview } from "@/lib/db";
import { canOpenPremade } from "@/lib/site-availability";
import { WorkspacePlanStatus } from "@/components/workspace-plan-status";

/** The places a project's work happens, named the same everywhere on this page. */
const PROJECT_TOOLS = [
  {
    title: "Documentation",
    detail: "Write reports and papers",
    icon: "description",
    to: "/projects/$projectId/documents",
  },
  {
    title: "Viva practice",
    detail: "Rehearse likely questions",
    icon: "record_voice_over",
    to: "/projects/$projectId/review",
  },
  {
    title: "AI Mentor",
    detail: "Get help when you’re stuck",
    icon: "support_agent",
    to: "/projects/$projectId/mentor",
  },
] as const;

const NAV = [
  { to: "/welcome", label: "Home", icon: "home" },
  { to: "/dashboard", label: "All projects", icon: "dashboard" },
  { to: "/credits", label: "Credits and plan", icon: "account_balance_wallet" },
  { to: "/settings", label: "Settings", icon: "tune" },
] as const;

export const Route = createFileRoute("/_authenticated/welcome")({
  head: () => ({
    meta: [
      { title: "Welcome — GetProjectHelper" },
      { name: "description", content: "Choose what to do next in GetProjectHelper." },
      { property: "og:title", content: "Welcome — GetProjectHelper" },
      { property: "og:description", content: "Choose what to do next in GetProjectHelper." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: WelcomePage,
});

function ProgressBar({ value }: { value: number }) {
  return (
    <span className="workspace-home__bar" aria-hidden="true">
      <span style={{ width: `${Math.min(100, value)}%` }} />
    </span>
  );
}

/** The page heading, set word by word so it can rise into place. */
function PageHeading({ text }: { text: string }) {
  return (
    <h1 key={text}>
      {text.split(/\s+/).map((word, index) => (
        <Fragment key={index}>
          {index ? " " : null}
          <span style={{ "--word": Math.min(index, 6) } as CSSProperties}>{word}</span>
        </Fragment>
      ))}
    </h1>
  );
}

function CurrentProject({ overview }: { overview: ProjectOverview }) {
  const { project, progress, resumeSection, buildTotal, buildConfirmed } = overview;
  const params = { projectId: project.id };
  const step = buildTotal ? resumeSection : null;
  return (
    <section className="workspace-home__current" aria-labelledby="current-project">
      <div className="workspace-home__current-main">
        <div className="workspace-home__current-head">
          <h2 id="current-project">{project.name}</h2>
          <p>
            {buildTotal ? `${buildConfirmed} of ${buildTotal} steps done` : `${progress}% done`}
          </p>
        </div>
        <div className="workspace-home__progress">
          {buildTotal && buildTotal <= MAX_TRACK_STEPS ? (
            <StepTrack done={buildConfirmed} total={buildTotal} />
          ) : (
            <ProgressBar value={progress} />
          )}
        </div>
        <div className="workspace-home__next">
          <div className="min-w-0">
            {step ? (
              <>
                <p>Step {step.position + 1}</p>
                <h3>{step.title}</h3>
                {step.question ? <p>{step.question}</p> : null}
              </>
            ) : (
              <h3>Open your build plan to see the first step</h3>
            )}
          </div>
          <Link to="/projects/$projectId/build" params={params} className="workspace-home__action">
            {progress > 0 ? "Continue building" : "Start building"}{" "}
            <ArrowRight aria-hidden="true" />
          </Link>
        </div>
      </div>
      <nav className="workspace-home__shortcuts" aria-label={`Tools for ${project.name}`}>
        {PROJECT_TOOLS.map((tool) => (
          <Link key={tool.to} to={tool.to} params={params}>
            <MaterialIcon name={tool.icon} />
            <span className="min-w-0">
              <span className="workspace-home__label">{tool.title}</span>
              <span className="workspace-home__detail">{tool.detail}</span>
            </span>
          </Link>
        ))}
      </nav>
    </section>
  );
}

function OtherProjects({ list, total }: { list: ProjectOverview[]; total: number }) {
  return (
    <section aria-labelledby="other-projects">
      <div className="workspace-home__section-head">
        <h2 id="other-projects">Your other projects</h2>
        <Link to="/dashboard">See all {total} projects</Link>
      </div>
      <div className="workspace-home__rows">
        {list.map((o) => (
          <Link
            key={o.project.id}
            to="/projects/$projectId/build"
            params={{ projectId: o.project.id }}
            className="workspace-home__row"
          >
            <span className="min-w-0">
              <span className="workspace-home__label">{o.project.name}</span>
              <span className="workspace-home__detail">
                {o.progress >= 100
                  ? "Finished"
                  : o.resumeSection
                    ? `Next step: ${o.resumeSection.title}`
                    : "Open your build plan"}
              </span>
            </span>
            <span className="workspace-home__progress">
              <ProgressBar value={o.progress} />
              <span>{o.progress}%</span>
            </span>
            <ChevronRight aria-hidden="true" />
          </Link>
        ))}
      </div>
    </section>
  );
}

/** The three ways to begin, each opening its own starting screen. */
const START_WAYS = [
  {
    start: "idea",
    title: "I have an idea",
    detail: "Describe it in a sentence. We’ll turn it into a step-by-step plan.",
    action: "Write my idea",
    Art: IdeaArt,
  },
  {
    start: "suggest",
    title: "Suggest one for me",
    detail: "Pick a subject and a level, then choose from projects that fit.",
    action: "See suggestions",
    Art: SuggestArt,
  },
  {
    start: "job",
    title: "I’m aiming for a job",
    detail: "Paste the job description to build a project that shows its skills.",
    action: "Use a job description",
    Art: JobArt,
  },
] as const;

function StartSomething({ first }: { first: boolean }) {
  const availability = usePremadeAvailability();
  const { isAdmin } = useIsAdmin();
  const buyOpen = canOpenPremade(availability.data === true, isAdmin);
  const buy = (detail: string) => (
    <>
      <ReadyArt locked={!buyOpen} />
      <span className="min-w-0">
        <span className="workspace-home__label">Buy a ready-made project</span>
        <span className="workspace-home__detail">{detail}</span>
      </span>
    </>
  );

  return (
    <section aria-labelledby="start-project">
      <div className="workspace-home__section-head">
        <h2 id="start-project">{first ? "How do you want to start?" : "Start a new project"}</h2>
      </div>
      <div className="workspace-home__starts">
        {START_WAYS.map(({ start, title, detail, action, Art }) => (
          <Link
            key={start}
            to="/new-project"
            search={{ start }}
            className={`workspace-home__start is-${start}`}
          >
            <span className="workspace-home__start-art">
              <Art />
            </span>
            <span className="workspace-home__start-text">
              <span className="workspace-home__start-title">{title}</span>
              <span className="workspace-home__detail">{detail}</span>
              <span className="workspace-home__start-action">
                {action} <ArrowRight aria-hidden="true" />
              </span>
            </span>
          </Link>
        ))}
      </div>
      {buyOpen ? (
        <Link to="/premade" className="workspace-home__buy">
          {buy("Pay once and follow a guided project.")}
          <ChevronRight aria-hidden="true" />
        </Link>
      ) : (
        <div className="workspace-home__buy is-closed">
          {buy("Not open yet. Start with one of the options above for now.")}
        </div>
      )}
    </section>
  );
}

/** Opens the tool for the current project; the arrow lists the others when there are any. */
function SidebarTool({
  tool,
  current,
  others,
}: {
  tool: (typeof PROJECT_TOOLS)[number];
  current: ProjectOverview;
  others: ProjectOverview[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`workspace-home-sidebar__tool ${open ? "is-open" : ""}`}>
      <div className="workspace-home-sidebar__tool-row">
        <Link
          to={tool.to}
          params={{ projectId: current.project.id }}
          title={`${tool.title} for ${current.project.name}`}
        >
          <MaterialIcon name={tool.icon} />
          <span>{tool.title}</span>
        </Link>
        {others.length ? (
          <button
            type="button"
            aria-expanded={open}
            aria-label={`${tool.title} for another project`}
            onClick={() => setOpen((value) => !value)}
          >
            <ChevronDown className="workspace-home-sidebar__tool-chevron" aria-hidden="true" />
          </button>
        ) : null}
      </div>
      {open ? (
        <div className="workspace-home-sidebar__tool-projects">
          {others.slice(0, 5).map(({ project }) => (
            <Link
              key={project.id}
              to={tool.to}
              params={{ projectId: project.id }}
              className="workspace-home-sidebar__tool-project"
              title={project.name}
            >
              <span>{project.name}</span>
            </Link>
          ))}
          {others.length > 5 ? (
            <Link to="/dashboard" className="workspace-home-sidebar__tool-project">
              <span>All projects</span>
              <ArrowRight aria-hidden="true" />
            </Link>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function WorkspaceTools({
  overviews,
  current = overviews[0],
}: {
  overviews: ProjectOverview[];
  current: ProjectOverview | undefined;
}) {
  if (!current) return null;
  const others = overviews.filter((o) => o !== current);
  return (
    <div className="workspace-home-sidebar__tools">
      <p className="workspace-home-sidebar__label">Project tools</p>
      {PROJECT_TOOLS.map((tool) => (
        <SidebarTool key={tool.to} tool={tool} current={current} others={others} />
      ))}
      <div className="workspace-home-sidebar__tool">
        <div className="workspace-home-sidebar__tool-row">
          <Link
            to="/github"
            search={{ project: current.project.id }}
            title="Choose a project and push it to GitHub"
          >
            <span className="workspace-home-sidebar__github" aria-hidden="true">
              <Github />
            </span>
            <span>GitHub</span>
          </Link>
        </div>
      </div>
    </div>
  );
}

function WelcomePage() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const justPaid =
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("plan") === "success";
  const { data, isLoading, isError, refetch } = useProjectsOverview();
  const overviews = data ?? [];
  const current = overviews.find((o) => o.progress < 100);
  const others = [
    ...overviews.filter((o) => o !== current && o.progress < 100),
    ...overviews.filter((o) => o.progress >= 100),
  ].slice(0, 4);
  const nextStep = current?.buildTotal ? current.resumeSection?.title : undefined;
  const heading = current
    ? `Next up: ${nextStep ?? "your build plan"}`
    : overviews.length
      ? "Start your next project"
      : isLoading || isError
        ? "Your projects"
        : "Start your first project";

  return (
    <div className="welcome-screen workspace-home-surface landing-editorial min-h-[calc(100vh-4rem)] w-full">
      <div className="workspace-home-layout mx-auto grid w-full max-w-none grid-cols-1 gap-5 px-4 py-6 sm:px-6 sm:py-9 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-10 xl:px-10">
        <aside className="workspace-home-sidebar" aria-label="Workspace sidebar">
          <p className="workspace-home-sidebar__label">Workspace</p>
          <nav className="workspace-home-sidebar__nav" aria-label="Workspace navigation">
            {NAV.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className={`workspace-home-sidebar__link ${pathname === item.to ? "is-active" : ""}`}
                aria-current={pathname === item.to ? "page" : undefined}
              >
                <MaterialIcon name={item.icon} />
                <span>{item.label}</span>
              </Link>
            ))}
          </nav>
          <WorkspaceTools overviews={overviews} current={current} />
        </aside>
        <main className="workspace-home min-w-0">
          <header className="workspace-home__header">
            <PageHeading text={heading} />
            <p>
              {current
                ? `Continue ${current.project.name}, or start something new.`
                : overviews.length
                  ? "Everything here is finished."
                  : isLoading || isError
                    ? "Your projects and tools are here."
                    : "We’ll guide you through each step."}
            </p>
          </header>

          {justPaid ? <WorkspacePlanStatus justPaid /> : null}

          <StartSomething first={!isLoading && !isError && !overviews.length} />

          {isLoading ? (
            <p className="workspace-home__message" role="status">
              Loading your projects…
            </p>
          ) : isError ? (
            <p className="workspace-home__message" role="alert">
              Your projects couldn’t be loaded.
              <button type="button" onClick={() => void refetch()}>
                Try again
              </button>
            </p>
          ) : null}

          {current ? <CurrentProject overview={current} /> : null}
          {others.length ? <OtherProjects list={others} total={overviews.length} /> : null}
          {justPaid ? null : <WorkspacePlanStatus justPaid={false} />}
        </main>
      </div>
    </div>
  );
}
