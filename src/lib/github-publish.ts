/** Rules for what goes to GitHub. Pure logic, shared by the server and tests. */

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

export function planPublish(entries: { path: string; type: string; content: string }[]) {
  const plan: PublishPlan = { files: [], skipped: [], secrets: [], empty: 0 };
  for (const { path, type, content } of entries) {
    if (type !== "file") continue;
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
