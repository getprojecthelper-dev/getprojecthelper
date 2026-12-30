/** Turns workspace files into a tidy repository: a complete README, a .gitignore and real folders. */

import { detailSections, type ProjectDetails, type ReadmeSection } from "@/lib/readme-details";

export interface RepoEntry {
  path: string;
  type: string;
  content: string;
  /** Made for GitHub; the student's workspace has no such file. */
  added?: boolean;
}

export interface RepoProject {
  name: string;
  description: string | null;
  /** What the student did in the app. */
  details?: ProjectDetails | undefined;
}

type RepoFile = { path: string; content: string };

export const README = "README.md";
const GITIGNORE = [
  "# Python",
  "__pycache__/",
  "*.py[cod]",
  ".venv/",
  "venv/",
  ".ipynb_checkpoints/",
  "",
  "# JavaScript",
  "node_modules/",
  "dist/",
  "",
  "# Private settings",
  ".env",
  ".env.*",
  "!.env.example",
  "",
  "# System files",
  ".DS_Store",
  "Thumbs.db",
  "",
].join("\n");

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();
const baseName = (path: string) => path.slice(path.lastIndexOf("/") + 1);

/** Instructions saved as a file by mistake, such as "Project files". */
export const isStray = (path: string) => /\s/.test(baseName(path)) && !/\.\w+$/.test(path);

/** True when a step still has to fill this file. A new notebook is valid JSON without cells. */
export function isUnbuilt({ path, content }: RepoFile): boolean {
  // These are meant to be blank.
  if (/(^|\/)(__init__\.py|\.gitkeep|\.nojekyll|py\.typed)$/.test(path)) return false;
  if (!content.trim()) return true;
  if (!/\.ipynb$/i.test(path)) return false;
  try {
    const { cells } = JSON.parse(content) as { cells?: unknown };
    return Array.isArray(cells) && cells.length === 0;
  } catch {
    return false;
  }
}

/** Adds the files every repository needs. The README's text is completed by `buildReadme`. */
export function repoEntries(entries: RepoEntry[]): RepoEntry[] {
  const files = entries.filter((entry) => entry.type === "file");
  // GitHub starts each repository with README.md, so another spelling would show up twice.
  const readme =
    files.find((file) => file.path === README) ??
    files.find((file) => file.path.toLowerCase() === "readme.md");
  const result = files.filter((file) => file !== readme);
  result.push(
    readme?.content.trim()
      ? { ...readme, path: README }
      : { path: README, type: "file", content: "", added: true },
  );
  if (!files.some((file) => file.path === ".gitignore")) {
    result.push({ path: ".gitignore", type: "file", content: GITIGNORE, added: true });
  }
  for (const { path, type } of entries) {
    // Git drops empty folders, so a data folder the README mentions would be missing.
    if (type !== "directory" || entries.some((other) => other.path.startsWith(`${path}/`))) {
      continue;
    }
    result.push({ path: `${path}/.gitkeep`, type: "file", content: "", added: true });
  }
  return result.sort((a, b) => a.path.localeCompare(b.path));
}

type Branch = Map<string, Branch>;

/** An ASCII tree of the pushed files, folders first. */
export function fileTree(paths: string[]): string {
  const root: Branch = new Map();
  for (const path of paths) {
    let branch = root;
    const parts = path.split("/");
    parts.forEach((part, index) => {
      const isFile = index === parts.length - 1;
      if (isFile && part === ".gitkeep") return;
      const key = isFile ? part : `${part}/`;
      const next = branch.get(key) ?? new Map<string, Branch>();
      branch.set(key, next);
      branch = next;
    });
  }
  const draw = (branch: Branch, indent: string): string[] =>
    [...branch]
      .sort(
        ([a], [b]) => Number(b.endsWith("/")) - Number(a.endsWith("/")) || a.localeCompare(b, "en"),
      )
      .flatMap(([name, children], index, all) => {
        const last = index === all.length - 1;
        return [
          `${indent}${last ? "└── " : "├── "}${name}`,
          ...draw(children, `${indent}${last ? "    " : "│   "}`),
        ];
      });
  return draw(root, "").join("\n");
}

const shellPath = (path: string) => (/^[\w./-]+$/.test(path) ? path : `"${path}"`);
const bash = (commands: string[]) => `\`\`\`bash\n${commands.join("\n")}\n\`\`\``;
const topFirst = (files: RepoFile[]) =>
  [...files].sort((a, b) => a.path.split("/").length - b.path.split("/").length);

function npm(file: RepoFile, command: string) {
  const folder = file.path.includes("/") ? file.path.slice(0, file.path.lastIndexOf("/")) : "";
  return `npm ${folder ? `--prefix ${shellPath(folder)} ` : ""}${command}`;
}

function setupCommands(files: RepoFile[]): string[] {
  return topFirst(files).flatMap((file) =>
    baseName(file.path) === "requirements.txt"
      ? [`pip install -r ${shellPath(file.path)}`]
      : baseName(file.path) === "package.json"
        ? [npm(file, "install")]
        : [],
  );
}

/** Only commands the files themselves prove will work. */
function runCommands(files: RepoFile[]): string[] {
  const commands: string[] = [];
  const python = topFirst(files.filter((file) => file.path.endsWith(".py")));
  const streamlit = python.find(
    (file) =>
      /^\s*(import|from)\s+streamlit\b/m.test(file.content) && !/(^|\/)pages\//.test(file.path),
  );
  const django = python.find((file) => baseName(file.path) === "manage.py");
  const api = python.find((file) => /^\w+\s*(:.*)?=\s*FastAPI\(/m.test(file.content));
  const script = python.find((file) => /^(main|app|run)\.py$/.test(baseName(file.path)));
  if (django) commands.push(`python ${shellPath(django.path)} runserver`);
  if (api) {
    const name = /^(\w+)\s*(?::.*)?=\s*FastAPI\(/m.exec(api.content)?.[1] ?? "app";
    commands.push(`uvicorn ${api.path.slice(0, -3).replaceAll("/", ".")}:${name} --reload`);
  }
  if (streamlit) commands.push(`streamlit run ${shellPath(streamlit.path)}`);
  if (!commands.length && script) commands.push(`python ${shellPath(script.path)}`);
  for (const file of topFirst(files)) {
    if (baseName(file.path) !== "package.json") continue;
    try {
      const { scripts } = JSON.parse(file.content) as { scripts?: Record<string, string> };
      if (scripts?.["dev"]) commands.push(npm(file, "run dev"));
      else if (scripts?.["start"]) commands.push(npm(file, "start"));
    } catch {
      // A half-written package.json has no command to suggest.
    }
  }
  return commands;
}

/** Where the first section starts, so the project's story can go between the title and it. */
function introEnd(text: string): number {
  let position = 0;
  let fenced = false;
  for (const row of text.split("\n")) {
    if (/^ *(```|~~~)/.test(row)) fenced = !fenced;
    else if (!fenced && /^#{2,6}\s/.test(row)) return position;
    position += row.length + 1;
  }
  return text.length;
}

/**
 * Keeps everything the student's README says and adds only the standard parts it lacks.
 * `files` are the ones being pushed, so the README never lists a file that isn't there.
 */
export function buildReadme(text: string, files: RepoFile[], project: RepoProject): string {
  const original = text.replace(/\r\n/g, "\n").trim();
  // A comment in a code sample looks like a heading.
  const prose = original.replace(/^ *(```|~~~)[\s\S]*?^ *\1.*$/gm, "");
  const headings = [...prose.matchAll(/^#{1,6}\s+(.+)$/gm)].map((match) => match[1] ?? "");
  const covers = (topic: RegExp) => headings.some((heading) => topic.test(heading));
  const parts: string[] = [];

  const titled = /^#\s+\S/m.test(prose) || /^.+\n=+\s*$/m.test(prose) || /<h1[\s>]/i.test(prose);
  if (!titled) parts.push(`# ${oneLine(project.name) || "My project"}`);
  const description = oneLine(project.description ?? "");
  const { about, results } = project.details
    ? detailSections(project.details)
    : { about: [], results: [] };
  const add = (sections: ReadmeSection[]) => {
    for (const { title, body, covered } of sections) {
      if (!covers(covered)) parts.push(`## ${title}\n\n${body}`);
    }
  };
  const split = introEnd(original);
  const intro = original.slice(0, split).trim();
  const rest = original.slice(split).trim();
  if (intro) parts.push(intro);
  if (!original && description) parts.push(description);
  add(about);
  if (rest) parts.push(rest);

  const built = files.filter((file) => !isUnbuilt(file));
  const setup = setupCommands(built);
  if (setup.length && !covers(/set.?up|install|getting started|quick ?start/i)) {
    parts.push(`## Setup\n\nInstall what the project needs:\n\n${bash(setup)}`);
  }

  const run = runCommands(built).filter((command) => !original.includes(command));
  const notebooks = built.filter((file) => /\.ipynb$/i.test(file.path));
  if (
    (run.length || notebooks.length) &&
    !covers(/\brun(ning)?\b|usage|how to use|getting started|quick ?start/i)
  ) {
    const steps: string[] = [];
    if (notebooks.length) {
      const list = notebooks.map((file, index) => `${index + 1}. \`${file.path}\``).join("\n");
      steps.push(`Run the notebooks in this order:\n\n${list}`);
    }
    if (run.length) steps.push(`Start the project with:\n\n${bash(run)}`);
    parts.push(`## How to run\n\n${steps.join("\n\n")}`);
  }

  if (!/[├└]──/.test(original) && !covers(/structure|layout/i)) {
    const tree = fileTree(files.map((file) => file.path));
    parts.push(`## Project structure\n\n\`\`\`text\n${tree}\n\`\`\``);
  }
  add(results);
  return `${parts.join("\n\n")}\n`;
}
