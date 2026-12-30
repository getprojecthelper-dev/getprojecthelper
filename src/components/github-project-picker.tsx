import "@/components/settings.css";
import "@/components/github-project-picker.css";

import { useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ExternalLink, Github, Loader2 } from "lucide-react";
import { useState } from "react";

import { useGithubInfo } from "@/components/github-publish";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useProjectsOverview } from "@/lib/db";
import { readDraft, saveDraft } from "@/lib/github-draft";
import { publishChoicesSchema, repoNameFrom, type PublishListing } from "@/lib/github-publish";
import {
  getGithubFiles,
  startGithubPublish,
  type GithubProjectFiles,
  type GithubPublishInfo,
} from "@/lib/github.functions";

const NOTES: Record<PublishListing["status"], string> = {
  ready: "",
  empty: "Empty",
  private: "Private, never pushed",
  secret: "Contains a key or password",
};
const canPush = (file: PublishListing) => file.status === "ready" || file.status === "empty";
const count = (n: number) => `${n} ${n === 1 ? "file" : "files"}`;

function Tick({
  label,
  paths,
  excluded,
  onChange,
}: {
  label: string;
  paths: string[];
  excluded: Set<string>;
  onChange: (paths: string[], include: boolean) => void;
}) {
  const on = paths.filter((path) => !excluded.has(path)).length;
  return (
    <label className="github-files__group">
      <input
        type="checkbox"
        disabled={!paths.length}
        checked={on > 0 && on === paths.length}
        ref={(input) => {
          if (input) input.indeterminate = on > 0 && on < paths.length;
        }}
        onChange={() => onChange(paths, on < paths.length)}
      />
      <span>{label}</span>
      <small>
        {on} of {paths.length}
      </small>
    </label>
  );
}

function FileList({
  files,
  excluded,
  onChange,
}: {
  files: PublishListing[];
  excluded: Set<string>;
  onChange: (paths: string[], include: boolean) => void;
}) {
  const folders = new Map<string, PublishListing[]>();
  for (const file of files) {
    const folder = file.path.includes("/") ? file.path.slice(0, file.path.lastIndexOf("/")) : "";
    folders.set(folder, [...(folders.get(folder) ?? []), file]);
  }
  const pushable = (list: PublishListing[]) => list.filter(canPush).map((file) => file.path);
  return (
    <div className="github-files">
      <Tick label="All files" paths={pushable(files)} excluded={excluded} onChange={onChange} />
      <div className="github-files__scroll">
        {[...folders]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([folder, list]) => (
            <div key={folder} role="group" aria-label={folder || "Main folder"}>
              {folder ? (
                <Tick
                  label={`${folder}/`}
                  paths={pushable(list)}
                  excluded={excluded}
                  onChange={onChange}
                />
              ) : null}
              {list.map((file) => (
                <label key={file.path} className="github-files__file" data-nested={folder !== ""}>
                  <input
                    type="checkbox"
                    disabled={!canPush(file)}
                    checked={canPush(file) && !excluded.has(file.path)}
                    onChange={(event) => onChange([file.path], event.target.checked)}
                  />
                  <span>{file.path.slice(folder ? folder.length + 1 : 0)}</span>
                  {NOTES[file.status] ? <small>{NOTES[file.status]}</small> : null}
                </label>
              ))}
            </div>
          ))}
      </div>
    </div>
  );
}

function PushForm({
  projectId,
  project,
  info,
}: {
  projectId: string;
  project: GithubProjectFiles;
  info: GithubPublishInfo;
}) {
  const { repo, available } = info;
  const start = useServerFn(startGithubPublish);
  // Coming back from a cancelled or failed push keeps what was chosen.
  const [draft] = useState(() => {
    const saved = readDraft();
    return saved?.projectId === projectId ? saved : null;
  });
  const [name, setName] = useState(draft?.choices.name ?? repoNameFrom(project.name));
  const [description, setDescription] = useState(
    draft?.choices.description ?? project.description.replace(/\s+/g, " ").trim().slice(0, 300),
  );
  const defaultMessage = repo ? "Update project files" : "Add project files";
  const [message, setMessage] = useState(draft?.choices.message ?? defaultMessage);
  const [isPrivate, setIsPrivate] = useState(draft?.isPrivate ?? false);
  const [excluded, setExcluded] = useState(() => new Set(draft?.choices.excluded));

  const chosen = project.files.filter((file) => canPush(file) && !excluded.has(file.path));
  const parsed = publishChoicesSchema.safeParse({
    name,
    description,
    message: message.trim() || defaultMessage,
    excluded: project.files
      .filter((file) => file.status === "secret" || excluded.has(file.path))
      .map((file) => file.path),
  });
  const badName = !repo && !parsed.success;
  const hasContent = chosen.some((file) => file.status === "ready");

  const push = useMutation({
    mutationFn: async () => {
      if (!parsed.success) throw new Error("Check the repository name.");
      const result = await start({ data: { projectId, isPrivate, choices: parsed.data } });
      saveDraft({ projectId, isPrivate, choices: parsed.data });
      return result;
    },
    onSuccess: ({ url }) => window.location.assign(url),
  });
  const sending = push.isPending || push.isSuccess;

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        push.mutate();
      }}
    >
      <section className="settings-row">
        <div>
          <h2>Files</h2>
          <p>Untick anything you don’t want on GitHub. Private files and keys are never sent.</p>
          {repo ? <p>Unticked files that are already on GitHub stay as they are.</p> : null}
        </div>
        {project.files.length ? (
          <FileList
            files={project.files}
            excluded={excluded}
            onChange={(paths, include) =>
              setExcluded((current) => {
                const next = new Set(current);
                for (const path of paths) {
                  if (include) next.delete(path);
                  else next.add(path);
                }
                return next;
              })
            }
          />
        ) : (
          <div>
            <p>This project has no files yet. Build a step first.</p>
            <Button asChild variant="outline" className="github-picker__link">
              <Link to="/projects/$projectId/build" params={{ projectId }}>
                Open project
              </Link>
            </Button>
          </div>
        )}
      </section>

      <section className="settings-row">
        <div>
          <h2>Repository</h2>
          <p>
            {repo
              ? "This project is already on GitHub, so your files are added there."
              : "A new repository is created in your own GitHub account."}
          </p>
        </div>
        <div className="settings-fields">
          {repo ? (
            <a
              href={repo.url}
              target="_blank"
              rel="noopener noreferrer"
              className="github-picker__repo"
            >
              <Github aria-hidden="true" />
              <span>{repo.name}</span>
              <small>{repo.isPrivate ? "Private" : "Public"}</small>
              <ExternalLink aria-hidden="true" />
            </a>
          ) : (
            <>
              <div>
                <label htmlFor="github-name">Name</label>
                <Input
                  id="github-name"
                  value={name}
                  maxLength={100}
                  autoComplete="off"
                  spellCheck={false}
                  aria-invalid={badName}
                  aria-describedby="github-name-note"
                  onChange={(event) => setName(event.target.value)}
                />
                <p id="github-name-note" className={badName ? "github-picker__error" : undefined}>
                  {badName
                    ? "Use only letters, numbers, dots, hyphens and underscores."
                    : "If you already have a repository with this name, a number is added."}
                </p>
              </div>
              <div>
                <label htmlFor="github-description">Description</label>
                <textarea
                  id="github-description"
                  rows={4}
                  value={description}
                  maxLength={300}
                  onChange={(event) => setDescription(event.target.value)}
                />
              </div>
              <fieldset>
                <legend>Who can see it?</legend>
                {[
                  { value: false, label: "Public", note: "Anyone. Good for a portfolio." },
                  {
                    value: true,
                    label: "Private",
                    note: "Only you. GitHub will ask for wider access to your repositories.",
                  },
                ].map((choice) => (
                  <label key={choice.label} className="github-picker__choice">
                    <input
                      type="radio"
                      name="github-visibility"
                      checked={isPrivate === choice.value}
                      onChange={() => setIsPrivate(choice.value)}
                    />
                    <span>
                      {choice.label}
                      <small>{choice.note}</small>
                    </span>
                  </label>
                ))}
              </fieldset>
            </>
          )}
          <div>
            <label htmlFor="github-message">Commit message</label>
            <Input
              id="github-message"
              value={message}
              maxLength={200}
              placeholder={defaultMessage}
              onChange={(event) => setMessage(event.target.value)}
            />
          </div>
        </div>
      </section>

      <div className="settings-card__footer github-picker__footer">
        <div>
          <strong>
            {count(chosen.length)} to {repo ? repo.name : name.trim() || "a new repository"}
          </strong>
          {push.error ? (
            <p role="alert" className="github-picker__error">
              {push.error.message}
            </p>
          ) : (
            <p>
              {!available
                ? "Pushing isn’t open yet. You can still download files from the code editor."
                : !hasContent && project.files.length
                  ? "Choose at least one finished file."
                  : "GitHub asks you to sign in. We use that access once and never store it."}
            </p>
          )}
        </div>
        <Button
          type="submit"
          className="settings-save"
          disabled={!available || !hasContent || !parsed.success || sending}
        >
          {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Github className="h-4 w-4" />}
          {sending ? "Opening GitHub…" : "Push to GitHub"}
        </Button>
      </div>
    </form>
  );
}

function ProjectPush({ projectId }: { projectId: string }) {
  const load = useServerFn(getGithubFiles);
  const info = useGithubInfo(projectId);
  const project = useQuery({
    queryKey: ["github-files", projectId],
    queryFn: () => load({ data: { projectId } }),
    // Edits made in the code editor must show up here.
    staleTime: 0,
    gcTime: 0,
  });

  if (info.data && project.data) {
    return <PushForm projectId={projectId} project={project.data} info={info.data} />;
  }
  return (
    <div className="github-picker__message">
      {info.isError || project.isError ? (
        <>
          <p role="alert">We couldn’t load this project’s files.</p>
          <Button
            variant="outline"
            onClick={() => {
              void info.refetch();
              void project.refetch();
            }}
          >
            Try again
          </Button>
        </>
      ) : (
        <p role="status">Loading files…</p>
      )}
    </div>
  );
}

/** Project tools > GitHub: choose a project, its files and details, then push. */
export function GithubProjectPicker({ initialId }: { initialId?: string | undefined }) {
  const { data, isLoading, isError, refetch } = useProjectsOverview();
  const [pickedId, setPickedId] = useState(initialId);
  const projects = (data ?? []).map((overview) => overview.project);
  const picked = projects.find((project) => project.id === pickedId) ?? projects[0];

  return (
    <main className="settings-page github-picker">
      <header>
        <h1>Push a project to GitHub</h1>
        <p>Choose what to send, then push it to your own GitHub account.</p>
      </header>
      <div className="settings-card">
        {picked ? (
          <>
            <section className="settings-row">
              <div>
                <h2 id="github-project">Project</h2>
              </div>
              <select
                aria-labelledby="github-project"
                value={picked.id}
                onChange={(event) => setPickedId(event.target.value)}
              >
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
            </section>
            {/* Keyed so a choice or error never carries over to another project. */}
            <ProjectPush key={picked.id} projectId={picked.id} />
          </>
        ) : (
          <div className="github-picker__message">
            {isLoading ? (
              <p role="status">Loading your projects…</p>
            ) : isError ? (
              <>
                <p role="alert">Your projects couldn’t be loaded.</p>
                <Button variant="outline" onClick={() => void refetch()}>
                  Try again
                </Button>
              </>
            ) : (
              <>
                <h2>No projects yet</h2>
                <p>Build a project first, then come back to push it.</p>
                <Button asChild className="settings-save">
                  <Link to="/new-project">Start a project</Link>
                </Button>
              </>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
