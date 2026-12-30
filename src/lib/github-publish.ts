/** Rules for what goes to GitHub. Pure logic, shared by the page, the server and tests. */

import { z } from "zod";

/** What the student chose on the GitHub page. The server checks it again before pushing. */
export const publishChoicesSchema = z.object({
  name: z
    .string()
    .trim()
    .max(100)
    .regex(
      /^(?!\.{1,2}$)(?!.*\.git$)[A-Za-z0-9._-]+$/i,
      "Use only letters, numbers, dots, hyphens and underscores in the repository name.",
    ),
  description: z
    .string()
    .max(300)
    .transform((value) => value.replace(/\s+/g, " ").trim()),
  message: z.string().trim().min(1).max(200),
  /** Files the student left out. */
  excluded: z.array(z.string().max(500)).max(5000),
});
export type PublishChoices = z.infer<typeof publishChoicesSchema>;

export interface PublishListing {
  path: string;
  /** Private and secret files can never be pushed. */
  status: "ready" | "empty" | "private" | "secret";
}

export interface PublishFile {
  path: string;
  content: string;
}

export interface PublishPlan {
  files: PublishFile[];
  /** Left out because they are private or GitHub needs extra access for them. */
  skipped: string[];
  /** Files that seem to contain a real key or password. */
  secrets: string[];
  /** Files whose step has not been built yet. */
  empty: number;
}

const PRIVATE_FILE =
  /(^|\/)(\.env(\.(?!example$|sample$|template$)[^/]*)?|id_rsa|id_ed25519|[^/]+\.(pem|p12|pfx)|\.git|\.git\/.*)$/i;
const WORKFLOW_FILE = /^\.github\/workflows\//i;

const SECRET_PATTERNS = [
  /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bgh[pousr]_[A-Za-z0-9]{36,}\b/,
  /\bgithub_pat_[A-Za-z0-9_]{50,}\b/,
  /\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{32,}/,
  /\bAIza[0-9A-Za-z_-]{35}\b/,
  /\bxox[abprs]-[0-9A-Za-z-]{20,}/,
  /\b[sr]k_live_[0-9A-Za-z]{20,}/,
];

type Entry = { path: string; type: string; content: string };

export function planPublish(entries: Entry[], excluded: string[] = []) {
  const plan: PublishPlan = { files: [], skipped: [], secrets: [], empty: 0 };
  const leftOut = new Set(excluded);
  for (const { path, type, content } of entries) {
    if (type !== "file" || leftOut.has(path)) continue;
    if (PRIVATE_FILE.test(path) || WORKFLOW_FILE.test(path)) {
      plan.skipped.push(path);
      continue;
    }
    if (SECRET_PATTERNS.some((pattern) => pattern.test(content))) plan.secrets.push(path);
    if (!content.trim()) plan.empty += 1;
    plan.files.push({ path, content });
  }
  return plan;
}

/** Every project file, with the reason when it can't be pushed. */
export function listPublishFiles(entries: Entry[]): PublishListing[] {
  const plan = planPublish(entries);
  const skipped = new Set(plan.skipped);
  const secrets = new Set(plan.secrets);
  return entries
    .filter((entry) => entry.type === "file")
    .map(({ path, content }) => ({
      path,
      status: skipped.has(path)
        ? "private"
        : secrets.has(path)
          ? "secret"
          : content.trim()
            ? "ready"
            : "empty",
    }));
}

/** A GitHub-safe repository name made from the project's title. */
export function repoNameFrom(title: string): string {
  const name = title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 60)
    .replace(/^-+|-+$/g, "");
  return name || "my-project";
}
