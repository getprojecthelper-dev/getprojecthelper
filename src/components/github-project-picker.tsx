import "@/components/settings.css";
import "@/components/github-project-picker.css";

import { useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  ChevronDown,
  ExternalLink,
  File,
  FileCode,
  FileText,
  Folder,
  Github,
  Globe,
  Loader2,
  Lock,
  NotebookText,
} from "lucide-react";
import { useState, type ReactNode } from "react";

import { ContributionWord } from "@/components/contribution-word";
import { useGithubInfo } from "@/components/github-publish";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useProjectsOverview } from "@/lib/db";
import { readDraft, saveDraft } from "@/lib/github-draft";
import { publishChoicesSchema, repoNameFrom, type PublishListing } from "@/lib/github-publish";
import {
  getGithubFiles,
  getGithubReadme,
  startGithubPublish,
  type GithubProjectFiles,
  type GithubPublishInfo,
} from "@/lib/github.functions";
import { README } from "@/lib/repo-files";

const NOTES: Record<PublishListing["status"], string> = {
  ready: "",
  empty: "Not built yet",
  private: "Private, never pushed",
  secret: "Contains a key or password",
  stray: "Not a project file",
};
const VISIBILITY = [
  { value: false, label: "Public", icon: Globe, note: "Anyone can see it. Good for a portfolio." },
  {
    value: true,
    label: "Private",
    icon: Lock,
    note: "Only you can see it. GitHub will ask for wider access to your repositories.",
  },
];

// Names and colours as GitHub shows them.
const KINDS: { name: string; color: string; match: RegExp; icon: typeof File }[] = [
  { name: "Jupyter Notebook", color: "#da5b0b", match: /\.ipynb$/i, icon: NotebookText },
  { name: "Python", color: "#3572a5", match: /\.py$/i, icon: FileCode },
  { name: "TypeScript", color: "#3178c6", match: /\.tsx?$/i, icon: FileCode },
  { name: "JavaScript", color: "#b8a312", match: /\.(jsx?|mjs|cjs)$/i, icon: FileCode },
  { name: "HTML", color: "#e34c26", match: /\.html?$/i, icon: FileCode },
  { name: "CSS", color: "#663399", match: /\.s?css$/i, icon: FileCode },
  { name: "SQL", color: "#c77400", match: /\.sql$/i, icon: FileCode },
  { name: "Java", color: "#b07219", match: /\.java$/i, icon: FileCode },
  { name: "Markdown", color: "#083fa1", match: /\.md$/i, icon: FileText },
  { name: "Text and data", color: "#1a7f37", match: /\.(txt|csv|json|ya?ml)$/i, icon: FileText },
  { name: "Git settings", color: "#8590a0", match: /(^|\/)\.git\w+$/i, icon: File },
];
const OTHER = { name: "Other", color: "#6e7781", icon: File };
const kindOf = (path: string) => KINDS.find(({ match }) => match.test(path)) ?? OTHER;

function FileIcon({ path }: { path: string }) {
  const { icon: Icon, color } = kindOf(path);
  return <Icon aria-hidden="true" style={{ color }} />;
}

/** The repository as it will look on GitHub, updated as the choices change. */
function RepoSummary({
  name,
  description,
  isPrivate,
  paths,
  children,
}: {
  name: string;
  description: string;
  isPrivate: boolean;
  paths: string[];
  children: ReactNode;
}) {
  const kinds = new Map<string, { color: string; files: number }>();
  for (const path of paths) {
    const { name: kind, color } = kindOf(path);
    kinds.set(kind, { color, files: (kinds.get(kind)?.files ?? 0) + 1 });
  }
  const shown = [...kinds].sort(([, a], [, b]) => b.files - a.files);
  return (
    <section className="repo-summary" aria-label="How it will look on GitHub">
      <div className="repo-summary__about">
        <h2>
          <Github aria-hidden="true" />
          <span>{name || "Name your repository"}</span>
          <small>{isPrivate ? "Private" : "Public"}</small>
        </h2>
        {description.trim() ? <p>{description}</p> : null}
      </div>
      <div className="repo-summary__files">
        <strong>{paths.length ? `${count(paths.length)} chosen` : "No files chosen"}</strong>
        <div className="repo-summary__bar" aria-hidden="true">
          {shown.map(([kind, { color, files }]) => (
            <span key={kind} style={{ background: color, flexGrow: files }} />
          ))}
        </div>
        <ul>
          {shown.map(([kind, { color, files }]) => (
            <li key={kind}>
              <span style={{ background: color }} aria-hidden="true" />
              {kind} <small>{files}</small>
            </li>
          ))}
        </ul>
      </div>
      {children}
    </section>
  );
}

const canPush = (file: PublishListing) => file.status === "ready" || file.status === "empty";
const count = (n: number) => `${n} ${n === 1 ? "file" : "files"}`;

function Tick({
  label,
  folder = false,
  paths,
  excluded,
  onChange,
}: {
  label: string;
  folder?: boolean;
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
      {folder ? <Folder aria-hidden="true" /> : null}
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
  const [closed, setClosed] = useState<string[]>([]);
  const empty = files.filter((file) => file.status === "empty").map((file) => file.path);
  const emptyChosen = empty.some((path) => !excluded.has(path));
  return (
    <div className="github-files">
      {empty.length ? (
        <div className="github-files__notice">
          <p>
            {empty.length === 1 ? "1 file has" : `${empty.length} files have`} no code yet.
            {emptyChosen
              ? " Pushed now, they would be blank on GitHub."
              : " Left out of this push."}
          </p>
          <button type="button" onClick={() => onChange(empty, !emptyChosen)}>
            {emptyChosen ? "Leave out" : "Include"}
          </button>
        </div>
      ) : null}
      <Tick label="All files" paths={pushable(files)} excluded={excluded} onChange={onChange} />
      <div>
        {[...folders]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([folder, list]) => (
            <div key={folder} role="group" aria-label={folder || "Main folder"}>
              {folder ? (
                <div className="github-files__folder">
                  <Tick
                    label={folder}
                    folder
                    paths={pushable(list)}
                    excluded={excluded}
                    onChange={onChange}
                  />
                  <button
                    type="button"
                    aria-expanded={!closed.includes(folder)}
                    aria-label={`Show files in ${folder}`}
                    onClick={() =>
                      setClosed((current) =>
                        current.includes(folder)
                          ? current.filter((name) => name !== folder)
                          : [...current, folder],
                      )
                    }
                  >
                    <ChevronDown aria-hidden="true" />
                  </button>
                </div>
              ) : null}
              {(closed.includes(folder) ? [] : list).map((file) => (
                <label key={file.path} className="github-files__file" data-nested={folder !== ""}>
                  <input
                    type="checkbox"
                    disabled={!canPush(file)}
                    checked={canPush(file) && !excluded.has(file.path)}
                    onChange={(event) => onChange([file.path], event.target.checked)}
                  />
                  <FileIcon path={file.path} />
                  <span>{file.path.slice(folder ? folder.length + 1 : 0)}</span>
                  {file.added || NOTES[file.status] ? (
                    <small>{file.added ? "Added for you" : NOTES[file.status]}</small>
                  ) : null}
                </label>
              ))}
            </div>
          ))}
      </div>
    </div>
  );
}

/** Opens the README exactly as it will be pushed. */
function ReadmePreview({ projectId, excluded }: { projectId: string; excluded: string[] }) {
  const load = useServerFn(getGithubReadme);
  const [open, setOpen] = useState(false);
  const readme = useQuery({
    queryKey: ["github-readme", projectId, excluded],
    queryFn: () => load({ data: { projectId, excluded } }),
    enabled: open,
    staleTime: 0,
    gcTime: 0,
  });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline">
          Preview README
        </Button>
      </DialogTrigger>
      <DialogContent className="settings-dialog github-readme">
        <DialogHeader>
          <DialogTitle>README.md</DialogTitle>
          <DialogDescription>
            Your own text is kept. The rest comes from your project: its goals, dataset, progress,
            results and sources.
          </DialogDescription>
        </DialogHeader>
        {readme.isError ? (
          <p role="alert">The README couldn’t be loaded. Close this and try again.</p>
        ) : readme.data ? (
          // Focusable so the text can be scrolled with the keyboard.
          <pre tabIndex={0}>{readme.data.content}</pre>
        ) : (
          <p role="status">Loading README…</p>
        )}
      </DialogContent>
    </Dialog>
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
  // Blank files start unticked, so a repository never looks half finished by accident.
  const [excluded, setExcluded] = useState(
    () =>
      new Set(
        draft?.choices.excluded ??
          project.files.filter((file) => file.status === "empty").map((file) => file.path),
      ),
  );

  const chosen = project.files.filter((file) => canPush(file) && !excluded.has(file.path));
  const leftOut = project.files
    .filter((file) => file.status === "secret" || excluded.has(file.path))
    .map((file) => file.path);
  const parsed = publishChoicesSchema.safeParse({
    name,
    description,
    message: message.trim() || defaultMessage,
    excluded: leftOut,
  });
  const badName = !repo && !parsed.success;
  const hasContent = chosen.some((file) => file.status === "ready" && !file.added);
  const hasOwnFiles = project.files.some((file) => !file.added);
  const hasReadme = chosen.some((file) => file.path === README);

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
      className="github-push"
      onSubmit={(event) => {
        event.preventDefault();
        push.mutate();
      }}
    >
      <RepoSummary
        name={repo?.name ?? name.trim()}
        description={repo ? "" : description}
        isPrivate={repo?.isPrivate ?? isPrivate}
        paths={hasOwnFiles ? chosen.map((file) => file.path) : []}
      >
        <div className="github-push__action">
          <Button
            type="submit"
            className="settings-save"
            disabled={!available || !hasContent || !parsed.success || sending}
          >
            {sending ? <Loader2 className="animate-spin" /> : <Github />}
            {sending
              ? "Opening GitHub…"
              : chosen.length
                ? `Push ${count(chosen.length)} to GitHub`
                : "Push to GitHub"}
          </Button>
          {push.error ? (
            <p role="alert" className="github-picker__error">
              {push.error.message}
            </p>
          ) : (
            <p>
              {!available
                ? "Pushing isn’t open yet. You can still download files from the code editor."
                : !hasContent && hasOwnFiles
                  ? "Choose at least one finished file."
                  : "You’ll sign in on GitHub. We use that access once and never store it."}
            </p>
          )}
        </div>
      </RepoSummary>
      <section className="settings-card github-push__files" aria-labelledby="github-files">
        <header>
          <div>
            <h2 id="github-files">Files</h2>
            <p>
              Untick anything you don’t want on GitHub. Private files and keys are never sent.
              {repo ? " Unticked files that are already on GitHub stay as they are." : ""}
            </p>
          </div>
          {hasOwnFiles && hasReadme ? (
            <ReadmePreview projectId={projectId} excluded={leftOut} />
          ) : null}
        </header>
        {hasOwnFiles ? (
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
          <div className="github-picker__message">
            <p>This project has no files yet. Build a step first.</p>
            <Button asChild variant="outline">
              <Link to="/projects/$projectId/build" params={{ projectId }}>
                Open project
              </Link>
            </Button>
          </div>
        )}
      </section>

      <section className="settings-card github-push__details" aria-labelledby="github-repo">
        <header>
          <h2 id="github-repo">{repo ? "Your repository" : "Repository details"}</h2>
          <p>
            {repo
              ? "This project is already on GitHub, so your files are added there."
              : "Created in your own GitHub account."}
          </p>
        </header>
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
                aria-describedby={badName ? "github-name-note" : undefined}
                onChange={(event) => setName(event.target.value)}
              />
              {badName ? (
                <p id="github-name-note" className="github-picker__error">
                  Use only letters, numbers, dots, hyphens and underscores.
                </p>
              ) : null}
            </div>
            <div>
              <label htmlFor="github-description">Description</label>
              <textarea
                id="github-description"
                rows={3}
                value={description}
                maxLength={300}
                onChange={(event) => setDescription(event.target.value)}
              />
            </div>
            <fieldset aria-describedby="github-visibility-note">
              <legend>Who can see it?</legend>
              <div className="github-push__visibility">
                {VISIBILITY.map(({ value, label, icon: Icon }) => (
                  <label key={label}>
                    <input
                      type="radio"
                      name="github-visibility"
                      checked={isPrivate === value}
                      onChange={() => setIsPrivate(value)}
                    />
                    <Icon aria-hidden="true" />
                    {label}
                  </label>
                ))}
              </div>
              <p id="github-visibility-note">{VISIBILITY[isPrivate ? 1 : 0]?.note}</p>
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
      </section>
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
    <div className="settings-card github-picker__message">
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
      <header className="github-picker__header">
        <div>
          <h1>Put your project on GitHub</h1>
          <p>Choose what to send, then push it to your own account.</p>
        </div>
        {picked ? (
          <div className="github-picker__project">
            <label htmlFor="github-project">Project</label>
            <select
              id="github-project"
              value={picked.id}
              onChange={(event) => setPickedId(event.target.value)}
            >
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </select>
          </div>
        ) : null}
        <ContributionWord title={picked?.name ?? "Project"} />
      </header>
      {picked ? (
        // Keyed so a choice or error never carries over to another project.
        <ProjectPush key={picked.id} projectId={picked.id} />
      ) : (
        <div className="settings-card github-picker__message">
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
    </main>
  );
}
