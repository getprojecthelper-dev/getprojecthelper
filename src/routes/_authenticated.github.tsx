import { useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { CheckCircle2, ExternalLink, Loader2, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";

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
  } => ({
    gh_code: text(search["gh_code"]),
    gh_state: text(search["gh_state"]),
    gh_denied: search["gh_denied"] === undefined ? undefined : "1",
  }),
  head: () => ({
    meta: [
      { title: "Publish to GitHub — GetProjectHelper" },
      { name: "description", content: "Your project is being published to GitHub." },
      { name: "robots", content: "noindex, nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: GithubPublishPage,
});

// GitHub codes work once, so a repeated render must reuse the first attempt.
const attempts = new Map<string, Promise<GithubPublishResult>>();

function GithubPublishPage() {
  const { gh_code: code, gh_state: state } = Route.useSearch();
  const queryClient = useQueryClient();
  const [result, setResult] = useState<GithubPublishResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!code || !state) return;
    let attempt = attempts.get(code);
    if (!attempt) {
      attempt = finishGithubPublish({ data: { code, state } });
      attempts.set(code, attempt);
    }
    let active = true;
    attempt.then(
      (done) => {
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
  }, [code, state, queryClient]);

  const stopped = !code || !state;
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
      ? (error ?? "GitHub access wasn't approved, so your project stays only in your workspace.")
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
            <Button asChild variant="outline">
              <Link to="/welcome">Return to workspace</Link>
            </Button>
          ) : null}
        </div>
      </div>
    </main>
  );
}
