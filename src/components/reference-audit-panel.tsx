import { BookCheck, Check, Copy, Download, ExternalLink, Loader2, Wand2 } from "lucide-react";
import type { ReactNode } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  STATUS_LABEL,
  VERDICT_LABEL,
  auditReport,
  type ReferenceAudit,
  type ReferenceStatus,
  type SupportVerdict,
} from "@/lib/reference-audit";
import { formatReference, type DocReference } from "@/lib/references";
import { cn } from "@/lib/utils";

const GOOD = "border-success/30 bg-success/10 text-success";
const WARN = "border-warning/40 bg-warning/10 text-foreground";
const BAD = "border-destructive/30 bg-destructive/10 text-destructive";
const NEUTRAL = "border-border bg-muted/50 text-muted-foreground";

const STATUS_TONE: Record<ReferenceStatus, string> = {
  verified: GOOD,
  partial: WARN,
  unverified: BAD,
};
const VERDICT_TONE: Record<SupportVerdict, string> = {
  supports: GOOD,
  partly: WARN,
  does_not_support: BAD,
  cannot_tell: NEUTRAL,
};

function Tag({ tone, children }: { tone: string; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium",
        tone,
      )}
    >
      {children}
    </span>
  );
}

function DoiLink({ doi }: { doi: string }) {
  return (
    <a
      href={`https://doi.org/${doi}`}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1 break-all text-primary underline-offset-2 hover:underline"
    >
      doi.org/{doi}
      <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
    </a>
  );
}

function Remarks({
  title,
  empty,
  items,
}: {
  title: string;
  empty: string;
  items: { section: string; sentence: string; reason: string }[];
}) {
  return (
    <section className="panel p-5">
      <h3 className="font-medium">{title}</h3>
      {items.length ? (
        <ul className="mt-3 space-y-3 text-sm">
          {items.map((item, i) => (
            <li key={i}>
              <p>“{item.sentence}”</p>
              <p className="mt-0.5 text-muted-foreground">
                {item.section}: {item.reason}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-muted-foreground">{empty}</p>
      )}
    </section>
  );
}

export function ReferenceAuditPanel({
  title,
  references,
  style,
  audit,
  stale,
  unsaved,
  checking,
  applying,
  onCheck,
  onApply,
}: {
  title: string;
  references: DocReference[];
  style: "ieee" | "apa";
  audit: ReferenceAudit | null;
  /** The text or references changed after the audit ran. */
  stale: boolean;
  /** Edits exist that the server hasn't seen yet. */
  unsaved: boolean;
  checking: boolean;
  applying: boolean;
  onCheck: () => void;
  onApply: () => void;
}) {
  const copy = async (text: string, done: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(done);
    } catch {
      toast.error("Copying isn't available in this browser.");
    }
  };

  const downloadReport = () => {
    if (!audit) return;
    const url = URL.createObjectURL(
      new Blob([auditReport(title, audit, style)], { type: "text/markdown;charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "reference-audit.md";
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  if (!references.length) {
    return (
      <p className="text-sm text-muted-foreground">
        This document has no references. If it should, add keywords that name the topic and generate
        it again.
      </p>
    );
  }

  const count = (status: ReferenceStatus) =>
    audit?.references.filter((r) => r.status === status).length ?? 0;
  const uncited = audit?.references.filter((r) => !r.cited).length ?? 0;
  const fixable =
    audit?.references.filter(
      (r) => !r.cited || (r.corrected && r.issues.some((i) => !/retracted|didn't answer/.test(i))),
    ).length ?? 0;
  const verified = audit?.references.filter((r) => r.status === "verified") ?? [];

  return (
    <div className="space-y-4">
      <div className="panel flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6">
        <div className="max-w-xl">
          <p className="font-medium">Check references and citations</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Looks up every DOI at doi.org, compares the details with Crossref, then checks whether
            each source supports the sentence that cites it.
          </p>
          {unsaved ? (
            <p className="mt-2 text-sm">Save your edits first so the check covers them.</p>
          ) : null}
        </div>
        <Button disabled={checking || applying || unsaved} onClick={onCheck}>
          {checking ? <Loader2 className="animate-spin" /> : <BookCheck />}
          {checking ? "Checking…" : audit ? "Check again" : "Check references"}
        </Button>
      </div>

      {audit ? (
        <>
          {stale ? (
            <p role="status" className={cn("rounded-xl border p-4 text-sm", WARN)}>
              The document changed after this check. Check again for current results.
            </p>
          ) : null}

          <section className="panel p-5">
            <div className="flex flex-wrap items-center gap-2">
              <Tag tone={GOOD}>{count("verified")} verified</Tag>
              <Tag tone={WARN}>{count("partial")} partially verified</Tag>
              <Tag tone={BAD}>{count("unverified")} unverified</Tag>
              {uncited ? <Tag tone={NEUTRAL}>{uncited} never cited</Tag> : null}
            </div>
            <p className="mt-3 text-sm leading-6">
              {audit.review?.summary ??
                `The DOI and record checks finished, but the claims weren't checked. ${audit.reviewError}`}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {fixable && !stale ? (
                <Button size="sm" disabled={applying || checking || unsaved} onClick={onApply}>
                  {applying ? <Loader2 className="animate-spin" /> : <Wand2 />}
                  Correct details and remove uncited
                </Button>
              ) : null}
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  void copy(
                    references.map((r) => formatReference(r, style)).join("\n"),
                    "References copied.",
                  )
                }
              >
                <Copy /> Copy references
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={!verified.length}
                onClick={() =>
                  void copy(
                    verified.map((r) => `https://doi.org/${r.current.doi}`).join("\n"),
                    "Verified DOI links copied.",
                  )
                }
              >
                <Copy /> Copy verified DOIs
              </Button>
              <Button size="sm" variant="outline" onClick={downloadReport}>
                <Download /> Download report
              </Button>
            </div>
          </section>
        </>
      ) : null}

      <section className="panel divide-y divide-border">
        <h3 className="p-5 font-medium">References</h3>
        {(audit && !stale ? audit.references : null)?.map((ref) => {
          const claims = audit!.review?.claims.filter((c) => c.n === ref.n) ?? [];
          return (
            <article key={ref.n} className="space-y-3 p-5 text-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <p className="min-w-0 flex-1 basis-72 leading-6">
                  {formatReference(ref.current, style)}
                </p>
                <Tag tone={STATUS_TONE[ref.status]}>{STATUS_LABEL[ref.status]}</Tag>
              </div>
              <p className="flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">
                <DoiLink doi={ref.current.doi} />
                <span>
                  {ref.checkedWith.length
                    ? `Found in ${ref.checkedWith.join(", ")}`
                    : "Not found in any registry"}
                </span>
              </p>
              {ref.issues.length || !ref.cited ? (
                <ul className="list-disc space-y-1 pl-5">
                  {ref.issues.map((issue) => (
                    <li key={issue}>{issue}</li>
                  ))}
                  {ref.cited ? null : <li>Listed but never cited in the text.</li>}
                </ul>
              ) : null}
              {claims.map((claim, i) => (
                <div key={i} className="rounded-lg bg-muted/40 p-3">
                  <p>“{claim.sentence}”</p>
                  <p className="mt-2 flex flex-wrap items-center gap-2 text-muted-foreground">
                    <Tag tone={VERDICT_TONE[claim.verdict]}>{VERDICT_LABEL[claim.verdict]}</Tag>
                    <span className="min-w-0 flex-1 basis-56">{claim.reason}</span>
                  </p>
                </div>
              ))}
              {ref.replacement ? (
                <div className="rounded-lg border border-border p-3">
                  <p className="font-medium">Consider this paper instead</p>
                  <p className="mt-1 leading-6">
                    {formatReference(ref.replacement, style).replace(/^\[\d+\]\s*/, "")}
                  </p>
                  <p className="mt-1 text-muted-foreground">
                    <DoiLink doi={ref.replacement.doi} /> Read it before citing it.
                  </p>
                </div>
              ) : null}
            </article>
          );
        }) ??
          references.map((ref) => (
            <div key={ref.n} className="space-y-1 p-5 text-sm">
              <p className="leading-6">{formatReference(ref, style)}</p>
              <DoiLink doi={ref.doi} />
            </div>
          ))}
      </section>

      {audit?.review && !stale ? (
        <>
          <Remarks
            title="Claims that need a source"
            empty="No unsupported statements stood out."
            items={audit.review.needsSource}
          />
          <Remarks
            title="Claims that go further than your project shows"
            empty="Nothing claims results your project data doesn't show."
            items={audit.review.overstated}
          />
          <section className="panel p-5">
            <h3 className="font-medium">Topic coverage</h3>
            <ul className="mt-3 space-y-3 text-sm">
              {audit.review.coverage.map((c) => (
                <li key={c.area} className="flex gap-3">
                  <Check
                    className={cn(
                      "mt-0.5 h-4 w-4 shrink-0",
                      c.refs.length ? "text-success" : "invisible",
                    )}
                    aria-hidden="true"
                  />
                  <p>
                    <span className="font-medium">{c.area}</span>{" "}
                    {c.refs.length ? c.refs.map((n) => `[${n}]`).join(", ") : "(no source)"}
                    <span className="block text-muted-foreground">{c.comment}</span>
                  </p>
                </li>
              ))}
            </ul>
          </section>
          <p className="text-xs text-muted-foreground">
            Checked {new Date(audit.checked_at).toLocaleString()}. Record checks come from the
            registries. Claim checks are an AI reading of abstracts, not full papers, so read each
            source before you submit.
          </p>
        </>
      ) : null}
    </div>
  );
}
