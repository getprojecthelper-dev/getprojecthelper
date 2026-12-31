import { useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { CheckCircle2, ExternalLink, Loader2, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";

import { GithubProjectPicker } from "@/components/github-project-picker";
import { clearDraft, readDraft } from "@/lib/github-draft";
import { returnToProject } from "@/lib/github-window";
import { Button } from "@/components/ui/button";
import { finishGithubPublish, type GithubPublishResult } from "@/lib/github.functions";

const text = (value: unknown) => (typeof value === "string" ? value : undefined);

export const Route = createFileRoute("/_authenticated/github")({
  validateSearch: (
    search: Record<string, unknown>,
  ): {
    gh_code?: string | undefined;
    gh_state?: string | undefined;
    gh_denied?: string | undefined;
    project?: string | undefined;
  } => ({
    gh_code: text(search["gh_code"]),
    gh_state: text(search["gh_state"]),
    gh_denied: search["gh_denied"] === undefined ? undefined : "1",
    project: text(search["project"]),
  }),
  head: () => ({
    meta: [
      { title: "Publish to GitHub — GetProjectHelper" },
      { name: "description", content: "Choose a project and publish it to GitHub." },
      { name: "robots", content: "noindex, nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: GithubPage,
});

// GitHub codes work once, so a repeated render must reuse the first attempt.
const attempts = new Map<string, Promise<GithubPublishResult>>();

/** Opened from Project tools it asks which project; GitHub sends students back here to finish. */
function GithubPage() {
  const { gh_code, gh_state, gh_denied, project } = Route.useSearch();
  // Without choices in this tab, the sign-in was started by the pop-up on the build page.
  const [forProject] = useState(() => Boolean(gh_state) && !readDraft());
  if (!gh_code && !gh_state && !gh_denied) return <GithubProjectPicker initialId={project} />;
  return forProject ? <GithubWindowPage /> : <GithubPublishPage />;
}

const returns = new Map<string, Promise<boolean>>();

/** The small sign-in window: hands the result to the build page, then closes. */
function GithubWindowPage() {
  const { gh_code: code, gh_state: state = "" } = Route.useSearch();
  const [received, setReceived] = useState<boolean | null>(null);

  useEffect(() => {
    let handover = returns.get(state);
    if (!handover) {
      handover = returnToProject({ state, code });
      returns.set(state, handover);
    }
    let active = true;
    void handover.then((done) => {
      if (active) setReceived(done);
      if (done) window.close();
    });
    return () => {
      active = false;
    };
  }, [code, state]);

  if (received === false) return <GithubPublishPage />;
  return (
    <main className="workspace-home-surface flex min-h-[calc(100dvh-6rem)] items-center justify-center px-4 py-12 text-center">
      <div className="panel w-full max-w-md p-8" role="status">
        {received ? (
          <CheckCircle2 className="mx-auto h-10 w-10 text-success" />
        ) : (
          <Loader2 className="mx-auto h-10 w-10 animate-spin text-primary" />
        )}
        <h1 className="mt-4 font-display text-2xl">
          {received ? "Back to your project" : "Returning to your project"}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {received ? "You can close this window." : "This window closes by itself."}
        </p>
      </div>
    </main>
  );
}

function GithubPublishPage() {
  const { gh_code: code, gh_state: state } = Route.useSearch();
  const queryClient = useQueryClient();
  // Read once: a finished push clears it.
  const [draft] = useState(readDraft);
  const [result, setResult] = useState<GithubPublishResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!code || !state || !draft) return;
    let attempt = attempts.get(code);
    if (!attempt) {
      attempt = finishGithubPublish({ data: { code, state, choices: draft.choices } });
      attempts.set(code, attempt);
    }
    let active = true;
    attempt.then(
      (done) => {
        clearDraft();
        void queryClient.invalidateQueries({ queryKey: ["github-publish", done.projectId] });
        if (active) setResult(done);
      },
      (cause: unknown) => {
        if (active)
          setError(cause instanceof Error ? cause.message : "Couldn't publish. Please try again.");
      },
    );
    return () => {
      active = false;
    };
  }, [code, state, draft, queryClient]);

  const denied = !code || !state;
  const stopped = denied || !draft;
  const failed = stopped || error !== null;
  const title = result
    ? result.changed
      ? "Your project is on GitHub"
      : "GitHub is already up to date"
    : failed
      ? stopped
        ? "Nothing was published"
        : "Couldn't publish your project"
      : "Publishing to GitHub";
  const message = result
    ? result.name
    : failed
      ? (error ??
        (denied
          ? "GitHub access wasn't approved, so your project stays only in your workspace."
          : "Your choices weren't found in this tab, so nothing was pushed. Start again."))
      : "Uploading your files. Keep this page open; it usually takes a few seconds.";

  return (
    <main className="workspace-home-surface flex min-h-[calc(100dvh-6rem)] items-center justify-center px-4 py-12 text-center">
      <div className="panel w-full max-w-xl p-8" aria-live="polite">
        {result ? (
          <CheckCircle2 className="mx-auto h-10 w-10 text-success" />
        ) : failed ? (
          <TriangleAlert className="mx-auto h-10 w-10 text-warning" />
        ) : (
          <Loader2 className="mx-auto h-10 w-10 animate-spin text-primary" />
        )}
        <h1 className="mt-4 font-display text-2xl">{title}</h1>
        <p className="mt-2 break-words text-sm text-muted-foreground">{message}</p>
        {result?.skipped.length ? (
          <p className="mt-2 text-sm text-muted-foreground">
            Left out for safety: {result.skipped.join(", ")}
          </p>
        ) : null}
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          {result ? (
            <>
              <Button asChild>
                <a href={result.url} target="_blank" rel="noopener noreferrer">
                  Open on GitHub <ExternalLink className="h-4 w-4" />
                </a>
              </Button>
              <Button asChild variant="outline">
                <Link to="/projects/$projectId/build" params={{ projectId: result.projectId }}>
                  Back to project
                </Link>
              </Button>
            </>
          ) : failed ? (
            <>
              <Button asChild>
                <Link to="/github" search={{ project: draft?.projectId }}>
                  Try again
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link to="/welcome">Return to workspace</Link>
              </Button>
            </>
          ) : null}
        </div>
      </div>
    </main>
  );
}
