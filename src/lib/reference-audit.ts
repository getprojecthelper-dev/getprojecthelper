/** Reference audit results and the pure rules behind them; shared by server and browser. */

import { formatReference, type DocReference } from "@/lib/references";

export type ReferenceStatus = "verified" | "partial" | "unverified";
export type SupportVerdict = "supports" | "partly" | "does_not_support" | "cannot_tell";

export interface AuditedReference {
  n: number;
  status: ReferenceStatus;
  /** What was found wrong or could not be confirmed. */
  issues: string[];
  /** Registries that actually returned a record for this DOI during the check. */
  checkedWith: string[];
  retracted: boolean;
  /** True when an abstract was available to compare claims against. */
  hasAbstract: boolean;
  cited: boolean;
  /** The entry as printed, and as the registry records it (null when no record was confirmed). */
  current: DocReference;
  corrected: DocReference | null;
  replacement: DocReference | null;
}

export interface AuditedClaim {
  n: number;
  section: string;
  sentence: string;
  verdict: SupportVerdict;
  reason: string;
}

export interface ClaimReview {
  claims: AuditedClaim[];
  needsSource: { section: string; sentence: string; reason: string }[];
  overstated: { section: string; sentence: string; reason: string }[];
  coverage: { area: string; refs: number[]; comment: string }[];
  summary: string;
}

export interface ReferenceAudit {
  checked_at: string;
  fingerprint: string;
  references: AuditedReference[];
  /** Null when the reading step could not run; `reviewError` says why. */
  review: ClaimReview | null;
  reviewError: string;
}

/* ------------------------------------------------------------------ */
/* Citations in text                                                   */
/* ------------------------------------------------------------------ */

export const CITE = /\[(\d+(?:\s*[-–,]\s*\d+)*)\]/g;

/** "2, 4-6" → [2, 4, 5, 6] */
export function expandCitation(group: string) {
  const out: number[] = [];
  for (const part of group.split(",")) {
    const [a, b] = part.split(/[-–]/).map((x) => parseInt(x.trim(), 10));
    if (a === undefined || Number.isNaN(a)) continue;
    if (b !== undefined && !Number.isNaN(b) && b >= a && b - a < 30) {
      for (let k = a; k <= b; k += 1) out.push(k);
    } else out.push(a);
  }
  return out;
}

/** Every sentence that carries a citation, with the reference numbers it cites. */
export function citedSentences(sections: { heading: string; body: string }[]) {
  const out: { section: string; sentence: string; refs: number[] }[] = [];
  for (const { heading, body } of sections) {
    for (const raw of body.split(/\n+|(?<=[.!?]["”)\]]*)\s+(?=["“(]?[A-Z])/)) {
      const sentence = raw.trim();
      const refs = [...new Set([...sentence.matchAll(CITE)].flatMap((m) => expandCitation(m[1]!)))];
      if (refs.length) out.push({ section: heading, sentence, refs });
    }
  }
  return out;
}

/** Identifies the text and references an audit was run against, so edits show it as out of date. */
export function auditFingerprint(sections: { body: string }[], refs: DocReference[]) {
  const text = `${sections.map((s) => s.body).join("\n")}|${refs.map((r) => `${r.n}:${r.doi}`).join()}`;
  let hash = 5381;
  for (let i = 0; i < text.length; i += 1) hash = ((hash * 33) ^ text.charCodeAt(i)) >>> 0;
  return `${text.length}-${hash.toString(36)}`;
}

/* ------------------------------------------------------------------ */
/* Judging one reference                                               */
/* ------------------------------------------------------------------ */

const plain = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

const samePages = (a: string, b: string) =>
  a.replace(/[\s–—]+/g, "-").replace(/-+/g, "-") === b.replace(/[\s–—]+/g, "-").replace(/-+/g, "-");

/** Differences between a printed reference and the registry's record, in plain words. */
export function compareReference(printed: DocReference, record: DocReference): string[] {
  const issues: string[] = [];
  const differs = (label: string, a: string, b: string, same = plain(a) === plain(b)) => {
    if (same || !b) return;
    issues.push(
      a ? `${label} is "${a}" but the record says "${b}".` : `${label} "${b}" is missing.`,
    );
  };
  differs("Title", printed.title, record.title);
  if (plain(printed.authors.join(" ")) !== plain(record.authors.join(" "))) {
    issues.push("The author list differs from the record.");
  }
  differs("Year", String(printed.year ?? ""), String(record.year ?? ""));
  differs("Journal or conference", printed.venue, record.venue);
  differs("Volume", printed.volume, record.volume);
  differs("Issue", printed.issue, record.issue);
  differs("Page range", printed.pages, record.pages, samePages(printed.pages, record.pages));
  differs("Article number", printed.articleNumber ?? "", record.articleNumber ?? "");
  return issues;
}

export type LookupState = "found" | "missing" | "unreachable";

/**
 * "Verified" needs both the DOI resolver and a matching publication record. A
 * service that did not answer is never read as a pass, nor as proof of a fake.
 */
export function judgeReference(input: {
  printed: DocReference;
  resolver: LookupState;
  registry: LookupState;
  record: DocReference | null;
  titleMatches: boolean;
  retracted: boolean;
}): Pick<AuditedReference, "status" | "issues" | "corrected"> {
  const { printed, resolver, registry, record, titleMatches, retracted } = input;
  const issues: string[] = [];
  if (retracted) issues.push("This paper has been retracted. Don't rely on it.");
  if (resolver === "missing") {
    issues.push("The DOI doesn't exist at doi.org.");
    return { status: "unverified", issues, corrected: null };
  }
  if (resolver === "unreachable")
    issues.push("doi.org didn't answer, so the DOI wasn't confirmed.");
  if (registry === "found" && record && !titleMatches) {
    issues.push(`The DOI belongs to a different work: "${record.title}".`);
    return { status: "unverified", issues, corrected: null };
  }
  if (registry !== "found" || !record) {
    issues.push(
      registry === "missing"
        ? "Crossref has no record for this DOI, so its details weren't confirmed."
        : "Crossref didn't answer, so the details weren't confirmed.",
    );
    return { status: resolver === "found" ? "partial" : "unverified", issues, corrected: null };
  }
  issues.push(...compareReference(printed, record));
  return {
    status: issues.length ? "partial" : "verified",
    issues,
    corrected: { ...record, n: printed.n },
  };
}

/** References that should be swapped out rather than corrected. */
export function needsReplacement(ref: AuditedReference, review: ClaimReview | null) {
  if (ref.retracted) return true;
  // An unanswered lookup is a reason to check again, not to replace a paper.
  if (ref.status === "unverified" && !ref.issues.some((i) => i.includes("didn't answer"))) {
    return true;
  }
  const claims = review?.claims.filter((c) => c.n === ref.n) ?? [];
  return claims.length > 0 && claims.every((c) => c.verdict === "does_not_support");
}

export function storedAudit(
  meta: Record<string, string> | null | undefined,
): ReferenceAudit | null {
  try {
    const parsed = JSON.parse(meta?.["reference_audit"] ?? "null") as ReferenceAudit | null;
    return parsed && Array.isArray(parsed.references) ? parsed : null;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Report                                                              */
/* ------------------------------------------------------------------ */

export const STATUS_LABEL: Record<ReferenceStatus, string> = {
  verified: "Verified",
  partial: "Partially verified",
  unverified: "Unverified",
};

export const VERDICT_LABEL: Record<SupportVerdict, string> = {
  supports: "Supports the claim",
  partly: "Partly supports it",
  does_not_support: "Doesn't support it",
  cannot_tell: "Can't tell",
};

const cell = (s: string) => s.replace(/\|/g, "\\|").replace(/\s+/g, " ").trim();

/** The whole audit as Markdown, for a supervisor or a submission folder. */
export function auditReport(title: string, audit: ReferenceAudit, style: "ieee" | "apa") {
  const { references: refs, review } = audit;
  const flagged = refs.filter((r) => r.status !== "verified" || r.retracted || !r.cited);
  const replaced = refs.filter((r) => r.replacement);
  const lines = [
    `# Reference audit: ${title}`,
    `Checked ${new Date(audit.checked_at).toLocaleString("en")}`,
    "",
    "## 1. Verification",
    "| Ref. | Title | Status | Records found | DOI |",
    "| --- | --- | --- | --- | --- |",
    ...refs.map(
      (r) =>
        `| [${r.n}] | ${cell(r.current.title)} | ${STATUS_LABEL[r.status]} | ${r.checkedWith.join(", ") || "None"} | https://doi.org/${r.current.doi} |`,
    ),
    "",
    "## 2. Incorrect or questionable references",
    ...(flagged.length
      ? flagged.map(
          (r) =>
            `- [${r.n}] ${[...r.issues, ...(r.cited ? [] : ["Listed but never cited in the text."])].join(" ")}`,
        )
      : ["None found."]),
    "",
    "## 3. Corrected references",
    ...refs.flatMap((r) =>
      r.corrected
        ? [formatReference(r.corrected, style), ""]
        : [`[${r.n}] Not confirmed. Check by hand before submitting.`, ""],
    ),
    "## 4. Suggested replacements",
    ...(replaced.length
      ? replaced.map(
          (r) =>
            `- For [${r.n}]: ${formatReference(r.replacement!, style).replace(/^\[\d+\]\s*/, "")}`,
        )
      : ["None suggested."]),
    "",
    "## 5. Do the citations support the claims?",
    ...(review
      ? [
          "Judged from abstracts, not full papers.",
          "",
          "| Ref. | Section | Sentence | Result | Reason |",
          "| --- | --- | --- | --- | --- |",
          ...review.claims.map(
            (c) =>
              `| [${c.n}] | ${cell(c.section)} | ${cell(c.sentence)} | ${VERDICT_LABEL[c.verdict]} | ${cell(c.reason)} |`,
          ),
          "",
          "Claims that need a source:",
          ...(review.needsSource.length
            ? review.needsSource.map((c) => `- ${c.section}: "${c.sentence}" ${c.reason}`)
            : ["- None found."]),
          "",
          "Claims that go further than the project shows:",
          ...(review.overstated.length
            ? review.overstated.map((c) => `- ${c.section}: "${c.sentence}" ${c.reason}`)
            : ["- None found."]),
        ]
      : [audit.reviewError || "Not checked."]),
    "",
    "## 6. Verified DOI links",
    ...(refs.some((r) => r.status === "verified")
      ? refs
          .filter((r) => r.status === "verified")
          .map((r) => `- [${r.n}] https://doi.org/${r.current.doi}`)
      : ["None."]),
    "",
    "## 7. Overall assessment",
    review?.summary || "Not assessed.",
    ...(review?.coverage ?? []).map(
      (c) =>
        `- ${c.area}: ${c.refs.length ? c.refs.map((n) => `[${n}]`).join(", ") : "no source"}. ${c.comment}`,
    ),
  ];
  return lines.join("\n");
}
