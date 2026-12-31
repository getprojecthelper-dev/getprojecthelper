import "@/components/settings.css";
import "@/components/github-commit-dialog.css";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, ExternalLink, Github, Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { FileIcon, VISIBILITY } from "@/components/github-parts";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { clearDraft, saveDraft } from "@/lib/github-draft";
import { publishChoicesSchema, repoNameFrom } from "@/lib/github-publish";
import { openGithubWindow, waitForGithub } from "@/lib/github-window";
import {
  finishGithubPublish,
  getGithubChanges,
  startGithubPublish,
  type GithubProjectChanges,
  type GithubPublishInfo,
  type GithubPublishResult,
} from "@/lib/github.functions";

type Repo = GithubPublishInfo["repo"];
type Step = "choose" | "opening" | "waiting" | "sending";

const count = (n: number) => `${n} ${n === 1 ? "file" : "files"}`;

/** Commits what changed since the last push without leaving the build page. */
export function GithubCommitDialog({
  projectId,
  repo,
  open,
  onOpenChange,
}: {
  projectId: string;
  repo: Repo;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    // An upload can't be stopped halfway, so the pop-up stays until it ends.
    <Dialog open={open} onOpenChange={(next) => (next || !busy) && onOpenChange(next)}>
      <DialogContent className="settings-dialog github-commit">
        <Changes
          projectId={projectId}
          repo={repo}
          onBusy={setBusy}
          onClose={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

function Changes({
  projectId,
  repo,
  onBusy,
  onClose,
}: {
  projectId: string;
  repo: Repo;
  onBusy: (busy: boolean) => void;
  onClose: () => void;
}) {
  const load = useServerFn(getGithubChanges);
  const changes = useQuery({
    queryKey: ["github-changes", projectId],
    queryFn: () => load({ data: { projectId } }),
    staleTime: 0,
    gcTime: 0,
    // A refresh while the pop-up is open would change what the student is confirming.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const [result, setResult] = useState<GithubPublishResult | null>(null);

  if (result) {
    return (
      <div className="github-commit__done" role="status">
        <CheckCircle2 aria-hidden="true" />
        <DialogTitle>
          {result.changed ? "Your changes are on GitHub" : "GitHub is already up to date"}
        </DialogTitle>
        <DialogDescription>{result.name}</DialogDescription>
        <footer>
          <Button type="button" variant="outline" onClick={onClose}>
            Close
          </Button>
          <Button asChild className="github-commit__push">
            <a href={result.url} target="_blank" rel="noopener noreferrer">
              Open on GitHub <ExternalLink aria-hidden="true" />
            </a>
          </Button>
        </footer>
      </div>
    );
  }
  return (
    <>
      <DialogHeader>
        <DialogTitle>{repo?.publishedAt ? "Commit your changes" : "Push to GitHub"}</DialogTitle>
        <DialogDescription>
          {repo ? (
            <>
              To{" "}
              <a href={repo.url} target="_blank" rel="noopener noreferrer">
                {repo.name}
              </a>
            </>
          ) : (
            "This makes a new repository in your own GitHub account."
          )}
        </DialogDescription>
      </DialogHeader>
      {changes.data ? (
        <CommitForm
          projectId={projectId}
          repo={repo}
          data={changes.data}
          onBusy={onBusy}
          onDone={setResult}
        />
      ) : changes.isError ? (
        <div className="github-commit__note">
          <p role="alert">{changes.error.message}</p>
          <Button type="button" variant="outline" onClick={() => void changes.refetch()}>
            Try again
          </Button>
        </div>
      ) : (
        <p role="status" className="github-commit__note">
          Looking for changed files…
        </p>
      )}
    </>
  );
}

function CommitForm({
  projectId,
  repo,
  data,
  onBusy,
  onDone,
}: {
  projectId: string;
  repo: Repo;
  data: GithubProjectChanges;
  onBusy: (busy: boolean) => void;
  onDone: (result: GithubPublishResult) => void;
}) {
  const start = useServerFn(startGithubPublish);
  const finish = useServerFn(finishGithubPublish);
  const queryClient = useQueryClient();
  const [unticked, setUnticked] = useState<Set<string>>(new Set());
  const [name, setName] = useState(() => repoNameFrom(data.name));
  const [isPrivate, setIsPrivate] = useState(false);
  const [message, setMessage] = useState("");
  const [step, setStep] = useState<Step>("choose");
  const [error, setError] = useState<string | null>(null);
  const stopWaiting = useRef<(() => void) | null>(null);
  const attempt = useRef(0);

  // Closing the pop-up cancels a sign-in that hasn't finished.
  useEffect(
    () => () => {
      attempt.current++;
      stopWaiting.current?.();
    },
    [],
  );

  const paths = data.changes.map((file) => file.path);
  const chosen = paths.filter((path) => !unticked.has(path));
  const firstPush = !repo?.publishedAt;
  const only = chosen.length === 1 ? chosen[0]?.split("/").at(-1) : undefined;
  const suggested = firstPush
    ? "Add project files"
    : only
      ? `Update ${only}`
      : `Update ${count(chosen.length)}`;
  const parsed = publishChoicesSchema.safeParse({
    name,
    description: data.description.replace(/\s+/g, " ").trim().slice(0, 300),
    message: message.trim() || suggested,
    excluded: [...data.excluded, ...unticked],
    changesOnly: true,
  });
  const badName = !repo && !parsed.success;

  const fail = (cause: unknown) => {
    onBusy(false);
    setStep("choose");
    setError(cause instanceof Error ? cause.message : "Couldn't push. Please try again.");
  };
  const cancel = () => {
    attempt.current++;
    stopWaiting.current?.();
    stopWaiting.current = null;
    setStep("choose");
  };

  const commit = async () => {
    if (!parsed.success) return;
    const choices = parsed.data;
    const current = ++attempt.current;
    setError(null);
    setStep("opening");
    // A new window copies this tab's saved choices, and leftovers would confuse it.
    clearDraft();
    const signIn = openGithubWindow();
    try {
      const { url } = await start({ data: { projectId, isPrivate, choices } });
      if (current !== attempt.current) {
        signIn?.close();
        return;
      }
      if (!signIn) {
        // Pop-ups are blocked: sign in on this page instead, as the GitHub page does.
        saveDraft({ projectId, isPrivate, choices });
        window.location.assign(url);
        return;
      }
      const state = new URL(url).searchParams.get("state") ?? "";
      stopWaiting.current = waitForGithub(state, ({ code }) => {
        stopWaiting.current = null;
        if (!code) {
          fail(new Error("GitHub access wasn't approved, so nothing was pushed."));
          return;
        }
        setStep("sending");
        onBusy(true);
        finish({ data: { code, state, choices } }).then((result) => {
          onBusy(false);
          void queryClient.invalidateQueries({ queryKey: ["github-publish", projectId] });
          onDone(result);
        }, fail);
      });
      setStep("waiting");
      signIn.location.href = url;
    } catch (cause) {
      signIn?.close();
      if (current === attempt.current) fail(cause);
    }
  };

  const toggle = (list: string[], include: boolean) =>
    setUnticked((old) => {
      const next = new Set(old);
      for (const path of list) {
        if (include) next.delete(path);
        else next.add(path);
      }
      return next;
    });

  if (step !== "choose") {
    return (
      <div className="github-commit__wait">
        <Loader2 aria-hidden="true" className="animate-spin" />
        <p role="status">
          {step === "opening"
            ? "Opening GitHub…"
            : step === "waiting"
              ? "Approve access in the GitHub window. Your files are sent as soon as you do."
              : `Sending ${count(chosen.length)} to GitHub. This takes a few seconds.`}
        </p>
        {step === "waiting" ? (
          <Button type="button" variant="outline" onClick={cancel}>
            Back
          </Button>
        ) : null}
      </div>
    );
  }

  const notes = [
    data.secrets.length
      ? `Not sent because of a key or password inside: ${data.secrets.join(", ")}.`
      : "",
    data.unbuilt
      ? `${count(data.unbuilt)} without code ${data.unbuilt === 1 ? "is" : "are"} left out until you build ${data.unbuilt === 1 ? "it" : "them"}.`
      : "",
  ].filter(Boolean);

  if (!paths.length) {
    return (
      <div className="github-commit__note">
        <p>Nothing has changed since your last push.</p>
        {notes.map((note) => (
          <p key={note}>{note}</p>
        ))}
      </div>
    );
  }

  return (
    <form
      className="github-commit__form"
      onSubmit={(event) => {
        event.preventDefault();
        void commit();
      }}
    >
      <div className="github-commit__files">
        <label>
          <input
            type="checkbox"
            checked={chosen.length === paths.length}
            ref={(input) => {
              if (input) input.indeterminate = chosen.length > 0 && chosen.length < paths.length;
            }}
            onChange={() => toggle(paths, chosen.length < paths.length)}
          />
          <strong>{firstPush ? count(paths.length) : `${count(paths.length)} changed`}</strong>
        </label>
        <ul>
          {data.changes.map(({ path, change }) => (
            <li key={path}>
              <label>
                <input
                  type="checkbox"
                  checked={!unticked.has(path)}
                  onChange={(event) => toggle([path], event.target.checked)}
                />
                <FileIcon path={path} />
                <span>{path}</span>
                {firstPush ? null : (
                  <small data-change={change}>{change === "new" ? "New" : "Changed"}</small>
                )}
              </label>
            </li>
          ))}
        </ul>
      </div>
      {notes.map((note) => (
        <p key={note}>{note}</p>
      ))}
      {repo ? null : (
        <div className="github-commit__repo">
          <div>
            <label htmlFor="commit-repo">Repository name</label>
            <Input
              id="commit-repo"
              value={name}
              maxLength={100}
              autoComplete="off"
              spellCheck={false}
              aria-invalid={badName}
              aria-describedby={badName ? "commit-repo-note" : undefined}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <div>
            <label htmlFor="commit-visibility">Who can see it?</label>
            <select
              id="commit-visibility"
              value={isPrivate ? "private" : "public"}
              onChange={(event) => setIsPrivate(event.target.value === "private")}
            >
              {VISIBILITY.map(({ label }) => (
                <option key={label} value={label.toLowerCase()}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          {badName ? (
            <p id="commit-repo-note" role="alert">
              Use only letters, numbers, dots, hyphens and underscores.
            </p>
          ) : null}
        </div>
      )}
      <div>
        <label htmlFor="commit-message">What did you change?</label>
        <Input
          id="commit-message"
          value={message}
          maxLength={200}
          placeholder={suggested}
          onChange={(event) => setMessage(event.target.value)}
        />
      </div>
      {error ? <p role="alert">{error}</p> : null}
      <Button
        type="submit"
        className="github-commit__push"
        disabled={!chosen.length || !parsed.success}
      >
        <Github aria-hidden="true" />
        {firstPush ? `Push ${count(chosen.length)}` : `Commit ${count(chosen.length)}`}
      </Button>
    </form>
  );
}
