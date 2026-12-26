import "@/components/workspace-home.css";
import { createFileRoute, Link, useRouterState } from "@tanstack/react-router";
import { ArrowRight, ChevronDown } from "lucide-react";

import { MaterialIcon } from "@/components/material-icon";
import { useProjectsOverview, type ProjectOverview } from "@/lib/db";
import { WorkspacePlanStatus } from "@/components/workspace-plan-status";
import { StartProject, TopicList } from "@/components/workspace-start";

/** The places a project's work happens, named the same everywhere on this page. */
const PROJECT_TOOLS = [
  {
    title: "Documentation",
    icon: "description",
    to: "/projects/$projectId/documents",
  },
  {
    title: "Viva practice",
    icon: "record_voice_over",
    to: "/projects/$projectId/review",
  },
  {
    title: "AI Mentor",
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
      { title: "Welcome — Project Helper" },
      { name: "description", content: "Choose what to do next in Project Helper." },
      { property: "og:title", content: "Welcome — Project Helper" },
      { property: "og:description", content: "Choose what to do next in Project Helper." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: WelcomePage,
});

function CurrentProject({ overview }: { overview: ProjectOverview }) {
  const { project, progress, resumeSection, buildTotal, buildConfirmed } = overview;
  const params = { projectId: project.id };
  return (
    <section className="workspace-home__current" aria-labelledby="current-project">
      <h1 id="current-project">{project.name}</h1>
      {buildTotal ? (
        <div className="workspace-home__steps" aria-hidden="true">
          {Array.from({ length: buildTotal }, (_, index) => (
            <span
              key={index}
              className={
                index < buildConfirmed ? "is-done" : index === buildConfirmed ? "is-next" : ""
              }
            />
          ))}
        </div>
      ) : null}
      <div className="workspace-home__next">
        <p>
          <strong>
            {resumeSection && buildTotal ? resumeSection.title : "Open your build plan"}
          </strong>
          <span>
            {buildTotal
              ? `Your next step. ${buildConfirmed} of ${buildTotal} done.`
              : "See the steps for this project."}
          </span>
        </p>
        <Link to="/projects/$projectId/build" params={params} className="workspace-home__action">
          {progress > 0 ? "Continue building" : "Start building"}
        </Link>
      </div>
      <nav className="workspace-home__tools" aria-label={`Tools for ${project.name}`}>
        {PROJECT_TOOLS.map((tool) => (
          <Link key={tool.to} to={tool.to} params={params}>
            {tool.title}
          </Link>
        ))}
      </nav>
    </section>
  );
}

function OtherProjects({
  list,
  total,
  hasCurrent,
}: {
  list: ProjectOverview[];
  total: number;
  hasCurrent: boolean;
}) {
  return (
    <section aria-labelledby="other-projects">
      <div className="workspace-home__list-head">
        <h2 id="other-projects">{hasCurrent ? "Your other projects" : "Finished"}</h2>
        <Link to="/dashboard" className="workspace-home__all">
          See all {total}
        </Link>
      </div>
      {list.map((o) => (
        <Link
          key={o.project.id}
          to="/projects/$projectId/build"
          params={{ projectId: o.project.id }}
          className="workspace-home__row"
        >
          <strong>{o.project.name}</strong>
          <span>
            {o.progress >= 100 ? "Finished" : (o.resumeSection?.title ?? "Open your build plan")}
          </span>
          <span>
            {o.buildTotal ? `${o.buildConfirmed} of ${o.buildTotal} steps` : `${o.progress}%`}
          </span>
        </Link>
      ))}
    </section>
  );
}

/** Each tool opens a list of projects, so a click never lands in the wrong one. */
function WorkspaceTools({ overviews }: { overviews: ProjectOverview[] }) {
  if (!overviews.length) return null;
  return (
    <div className="workspace-home-sidebar__tools">
      <p className="workspace-home-sidebar__label">Project tools</p>
      {PROJECT_TOOLS.map((tool) => (
        <details className="workspace-home-sidebar__tool" key={tool.to}>
          <summary>
            <MaterialIcon name={tool.icon} />
            <span>{tool.title}</span>
            <ChevronDown className="workspace-home-sidebar__tool-chevron" aria-hidden="true" />
          </summary>
          <div className="workspace-home-sidebar__tool-projects">
            {overviews.slice(0, 5).map(({ project }) => (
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
            {overviews.length > 5 ? (
              <Link to="/dashboard" className="workspace-home-sidebar__tool-project">
                <span>All projects</span>
                <ArrowRight aria-hidden="true" />
              </Link>
            ) : null}
          </div>
        </details>
      ))}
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
  const isNew = !isLoading && !isError && !overviews.length;
  const current = overviews.find((o) => o.progress < 100);
  const others = [
    ...overviews.filter((o) => o !== current && o.progress < 100),
    ...overviews.filter((o) => o.progress >= 100),
  ].slice(0, 4);

  return (
    <div className="welcome-screen workspace-home-surface landing-editorial min-h-[calc(100vh-4rem)] w-full">
      <div className="workspace-home-layout mx-auto grid w-full max-w-none grid-cols-1 gap-5 px-4 py-6 sm:px-6 sm:py-9 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-10 xl:px-10">
        <aside className="workspace-home-sidebar" aria-label="Workspace sidebar">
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
          <WorkspaceTools overviews={overviews} />
        </aside>
        <main className="workspace-home min-w-0">
          {isNew || current ? null : <h1>Your projects</h1>}

          {justPaid ? <WorkspacePlanStatus justPaid /> : null}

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
          {others.length ? (
            <OtherProjects list={others} total={overviews.length} hasCurrent={Boolean(current)} />
          ) : null}
          <StartProject first={isNew} />
          {isNew ? <TopicList /> : null}
          {justPaid ? null : <WorkspacePlanStatus justPaid={false} />}
        </main>
      </div>
    </div>
  );
}
