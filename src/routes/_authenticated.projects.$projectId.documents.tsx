import "@/components/documents-page-setup.css";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";

import { withMeter } from "@/components/credit-meter";
import {
  ArrowLeft,
  ArrowRight,
  BookOpenText,
  Check,
  ChevronDown,
  ClipboardList,
  Copy,
  Download,
  FileText,
  Lightbulb,
  Loader2,
  Plus,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  Wand2,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { CodeBlock } from "@/components/code-block";
import { MeterBar } from "@/components/metrics";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DocumentEditor } from "@/components/document-editor";
import { PaperSheet } from "@/components/paper-sheet";
import { ReferenceAuditPanel } from "@/components/reference-audit-panel";
import { editorHtmlToSections, parseRichHtml, sectionsToEditorHtml } from "@/lib/rich-text";
import { buildDocx } from "@/lib/doc-docx";
import { isTwoColumn } from "@/lib/paper-layout";
import { formatReference, referenceStyle, storedReferences } from "@/lib/references";
import { auditFingerprint, storedAudit, type ReferenceAudit } from "@/lib/reference-audit";
import { useProjects } from "@/lib/db";
import {
  DEFAULT_PAGES,
  DOC_TYPES,
  MAX_PAGES,
  MIN_PAGES,
  PAPER_SIZES,
  paperOrientation,
  paperFromMeta,
  CUSTOM_MAX_MM,
  CUSTOM_MIN_MM,
  type DocFormat,
  type DocType,
  type PaperOrientation,
  type PaperSizeId,
} from "@/lib/doc-templates";
import {
  analyzeDocument,
  applyReferenceFixes,
  auditReferences,
  deleteDocument,
  generateDocument,
  listDocuments,
  reviseDocument,
  updateDocument,
  type DocAuthor,
  type DocSection,
  type DocumentAnalysis,
  type GeneratedDocument,
} from "@/lib/documents.functions";
import { CREDIT_HOLDS, formatCredits } from "@/lib/credit-costs";
import { useProjectId } from "@/lib/use-workspace";
import { naturalWritingInstructions } from "@/lib/document-revision";

export const Route = createFileRoute("/_authenticated/projects/$projectId/documents")({
  head: () => ({
    meta: [
      { title: "Documentation Templates — GetProjectHelper" },
      {
        name: "description",
        content:
          "Pick a template — research paper, literature review, report or synopsis — and let AI draft it from your project data, readable and editable right here.",
      },
      { property: "og:title", content: "Documentation Templates — GetProjectHelper" },
      {
        property: "og:description",
        content:
          "AI-written academic documents built from your own project, readable and editable on site.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: DocumentsPage,
});

const emptyAuthor = (role = "Author"): DocAuthor => ({
  name: "",
  affiliation: "",
  email: "",
  role,
});

function DocumentsPage() {
  const projectId = useProjectId();
  const qc = useQueryClient();
  const list = useServerFn(listDocuments);
  const remove = useServerFn(deleteDocument);

  const [wizardType, setWizardType] = useState<DocType | null>(null);
  const [open, setOpen] = useState<GeneratedDocument | null>(null);

  const docs = useQuery({
    queryKey: ["documents", projectId],
    queryFn: () => list({ data: { projectId } }),
  });

  const templateIcons = {
    research_paper: FileText,
    literature_review: BookOpenText,
    project_report: ClipboardList,
    synopsis: Lightbulb,
  } as const;

  const del = useMutation({
    mutationFn: (id: string) => remove({ data: { id } }),
    onSuccess: () => {
      toast.success("Document deleted.");
      void qc.invalidateQueries({ queryKey: ["documents", projectId] });
    },
    onError: () => toast.error("That document couldn't be deleted."),
  });

  return (
    <div className="documents-page space-y-9 p-5 sm:p-7 lg:p-9">
      <header className="documents-page__header">
        <div className="documents-page__eyebrow">PROJECT DELIVERABLES</div>
        <PageHeader
          title="Documentation"
          description="Turn your project into a paper, review, report, or proposal. Choose a format to get started."
        />
        <p className="documents-page__note">
          Drafts stay editable here and can be exported as compile-ready LaTeX.
        </p>
      </header>

      <section className="documents-page__section" aria-labelledby="document-templates-title">
        <div className="documents-page__section-heading">
          <div>
            <h2 id="document-templates-title">Choose a document</h2>
            <p>Start with a structure that fits the work you need to present.</p>
          </div>
          <span>{String(DOC_TYPES.length).padStart(2, "0")} document types</span>
        </div>
        <div className="documents-page__templates">
          {DOC_TYPES.map((type, index) => {
            const TemplateIcon = templateIcons[type.id as keyof typeof templateIcons] ?? FileText;
            return (
              <button
                key={type.id}
                type="button"
                onClick={() => setWizardType(type)}
                className={`documents-page__template documents-page__template--${type.id}`}
              >
                <span className="documents-page__template-topline">
                  <span className="documents-page__template-icon">
                    <TemplateIcon aria-hidden="true" />
                  </span>
                  <span className="documents-page__template-number">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                </span>
                <span className="documents-page__template-title">{type.label}</span>
                <span className="documents-page__template-description">{type.description}</span>
                <span className="documents-page__template-formats">
                  {type.formats.slice(0, 2).map((f) => (
                    <Badge key={f.id} variant="secondary" className="documents-page__format-badge">
                      {f.label}
                    </Badge>
                  ))}
                  {type.formats.length > 2 ? (
                    <span className="documents-page__more-formats">
                      +{type.formats.length - 2} more
                    </span>
                  ) : null}
                </span>
                <span className="documents-page__template-action">
                  Choose format <ArrowRight aria-hidden="true" />
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <section
        className="documents-page__section documents-page__saved"
        aria-labelledby="saved-documents-title"
      >
        <div className="documents-page__section-heading">
          <div>
            <h2 id="saved-documents-title">Your documents</h2>
            <p>Documents created for this project appear here.</p>
          </div>
          {(docs.data ?? []).length > 0 ? <span>{(docs.data ?? []).length} saved</span> : null}
        </div>
        {docs.isLoading ? (
          <div className="documents-page__empty" role="status">
            Loading your documents…
          </div>
        ) : docs.isError ? (
          <div className="documents-page__empty" role="alert">
            <span className="documents-page__empty-mark">
              <FileText aria-hidden="true" />
            </span>
            <div>
              <p>Couldn’t load your documents</p>
              <span>Try again in a moment.</span>
            </div>
            <Button
              size="sm"
              variant="outline"
              className="documents-page__open-button ml-auto"
              onClick={() => void docs.refetch()}
            >
              Try again
            </Button>
          </div>
        ) : (docs.data ?? []).length === 0 ? (
          <div className="documents-page__empty">
            <span className="documents-page__empty-mark">
              <FileText aria-hidden="true" />
            </span>
            <div>
              <p>No documents yet</p>
              <span>Choose a template above to create the first one.</span>
            </div>
          </div>
        ) : (
          <div className="documents-page__document-list">
            {(docs.data ?? []).map((doc) => (
              <div key={doc.id} className="documents-page__document">
                <span className="documents-page__document-icon">
                  <FileText aria-hidden="true" />
                </span>
                <div className="documents-page__document-copy">
                  <p className="documents-page__document-title">{doc.title}</p>
                  <p className="documents-page__document-meta">
                    {doc.meta?.["doc_type_label"] ?? doc.doc_type} ·{" "}
                    {doc.meta?.["format_label"] ?? doc.format} ·{" "}
                    {doc.meta?.["page_count"]
                      ? `${doc.meta["page_count"]} pages, ${paperFromMeta(doc.meta).label} ${paperOrientation(doc.meta["orientation"])} · `
                      : ""}
                    {new Date(doc.created_at).toLocaleDateString(undefined, {
                      dateStyle: "medium",
                    })}
                  </p>
                </div>
                <div className="documents-page__document-actions">
                  <Button
                    size="sm"
                    variant="outline"
                    className="documents-page__open-button"
                    onClick={() => setOpen(doc)}
                  >
                    Open
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="documents-page__delete-button"
                    aria-label="Delete document"
                    onClick={() => del.mutate(doc.id)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {wizardType ? (
        <DocumentWizard
          projectId={projectId}
          type={wizardType}
          onClose={() => setWizardType(null)}
          onDone={(doc) => {
            setWizardType(null);
            setOpen(doc);
            void qc.invalidateQueries({ queryKey: ["documents", projectId] });
          }}
        />
      ) : null}

      {open ? (
        <DocumentViewer
          doc={open}
          onClose={() => setOpen(null)}
          onSaved={() => void qc.invalidateQueries({ queryKey: ["documents", projectId] })}
        />
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Wizard: format → import projects → details & members → generate      */
/* ------------------------------------------------------------------ */

function CreditBreakdown({ importedCount }: { importedCount: number }) {
  const draft = CREDIT_HOLDS.generate_document;
  const rows: { step: string; note: string; cost: number }[] = [
    { step: "Format selection", note: "Choosing a template layout", cost: 0 },
    {
      step: "Import project data",
      note: importedCount
        ? `${importedCount} extra project${importedCount > 1 ? "s" : ""} added as context`
        : "This project is always included",
      cost: 0,
    },
    {
      step: "AI draft",
      note: "Writing and formatting the document",
      cost: CREDIT_HOLDS.generate_document,
    },
    { step: "Export (LaTeX / text)", note: "Copy and download are free", cost: 0 },
  ];

  return (
    <div className="documents-wizard__credits panel space-y-3 p-4">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
          Credit breakdown
        </p>
        <Badge variant="secondary" className="text-[11px]">
          Estimate
        </Badge>
      </div>
      <ul className="space-y-2">
        {rows.map((row) => (
          <li key={row.step} className="flex items-start justify-between gap-3 text-sm">
            <span className="min-w-0">
              <span className="block">{row.step}</span>
              <span className="block text-xs text-muted-foreground">{row.note}</span>
            </span>
            <span
              className={`shrink-0 tabular-nums ${row.cost ? "font-medium" : "text-muted-foreground"}`}
            >
              {row.cost ? `${formatCredits(row.cost)} cr` : "Free"}
            </span>
          </li>
        ))}
      </ul>
      <div className="flex items-center justify-between border-t border-border pt-3 text-sm">
        <span className="font-medium">Reserved before you confirm</span>
        <span className="font-display text-base">{formatCredits(draft)} credits</span>
      </div>
      <p className="text-xs text-muted-foreground">
        {formatCredits(draft)} credits are held up front. The final charge follows actual AI usage,
        and any unused credits are returned when the document is ready.
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* ------------------------------------------------------------------ */

function DocumentWizard({
  projectId,
  type,
  onClose,
  onDone,
}: {
  projectId: string;
  type: DocType;
  onClose: () => void;
  onDone: (doc: GeneratedDocument) => void;
}) {
  const [step, setStep] = useState(0);
  const [format, setFormat] = useState<DocFormat | null>(type.formats[0] ?? null);
  const [title, setTitle] = useState("");
  const [titleTouched, setTitleTouched] = useState(false);
  const [venue, setVenue] = useState("");
  const [keywords, setKeywords] = useState("");
  const [notes, setNotes] = useState("");
  const [authors, setAuthors] = useState<DocAuthor[]>([emptyAuthor("Lead author")]);
  const [imported, setImported] = useState<string[]>([]);
  const [pagesInput, setPagesInput] = useState(String(DEFAULT_PAGES));
  const [paper, setPaper] = useState<PaperSizeId>("a4");
  const [orientation, setOrientation] = useState<PaperOrientation>("portrait");
  const pageCount = Number(pagesInput);
  const pagesValid =
    Number.isInteger(pageCount) && pageCount >= MIN_PAGES && pageCount <= MAX_PAGES;
  const [customWidth, setCustomWidth] = useState("210");
  const [customHeight, setCustomHeight] = useState("297");
  const inMmRange = (v: string) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= CUSTOM_MIN_MM && n <= CUSTOM_MAX_MM;
  };
  const paperValid = paper !== "custom" || (inMmRange(customWidth) && inMmRange(customHeight));

  const projects = useProjects();
  const generate = withMeter("generate_document", useServerFn(generateDocument));

  const current = (projects.data ?? []).find((p) => p.id === projectId) ?? null;

  /** Entering the details step pre-fills what we already know about the project. */
  const goToDetails = () => {
    if (!titleTouched) {
      const base = current?.name?.trim();
      if (base) setTitle(base);
    }
    if (!keywords.trim()) {
      const domain = (current as { domain?: string | null } | null)?.domain;
      const stack = (current as { tech_stack?: string[] | null } | null)?.tech_stack;
      const seed = [
        domain?.replaceAll("_", " "),
        ...(Array.isArray(stack) ? stack.slice(0, 4) : []),
      ]
        .filter(Boolean)
        .join(", ");
      if (seed) setKeywords(seed);
    }
    setStep(2);
  };

  const run = useMutation({
    mutationFn: () =>
      generate({
        data: {
          projectId,
          docType: type.id,
          docTypeLabel: type.label,
          format: format?.id ?? "",
          formatLabel: format?.label ?? "",
          formatBrief: format?.brief ?? "",
          title: title.trim(),
          authors: authors.filter((a) => a.name.trim()).map((a) => ({ ...a, name: a.name.trim() })),
          venue,
          keywords,
          notes,
          importedProjectIds: imported,
          pageCount,
          paperSize: paper,
          ...(paper === "custom"
            ? { customWidthMm: Number(customWidth), customHeightMm: Number(customHeight) }
            : {}),
          orientation,
        },
      }),
    onSuccess: (doc) => {
      toast.success("Your document is ready.");
      onDone(doc);
    },
    onError: (error: unknown) =>
      toast.error(error instanceof Error ? error.message : "The document couldn't be generated."),
  });

  const canContinue = step === 0 ? Boolean(format) && pagesValid && paperValid : true;
  const canGenerate = title.trim().length > 2 && authors.some((a) => a.name.trim());

  const setAuthor = (index: number, patch: Partial<DocAuthor>) =>
    setAuthors((prev) => prev.map((a, i) => (i === index ? { ...a, ...patch } : a)));

  return (
    <Dialog open onOpenChange={(v) => (v ? null : onClose())}>
      <DialogContent className="documents-wizard max-h-[92dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader className="documents-wizard__header pr-10">
          <DialogTitle>{type.label}</DialogTitle>
          <DialogDescription>
            {["Choose a format", "Import project data", "Paper details & members"][step]}
          </DialogDescription>
        </DialogHeader>

        <ol className="documents-wizard__steps">
          {["Format", "Import", "Details"].map((label, i) => (
            <li
              key={label}
              className={`documents-wizard__step ${i === step ? "is-current" : i < step ? "is-complete" : ""}`}
              aria-current={i === step ? "step" : undefined}
            >
              <span className="documents-wizard__step-number">
                {i < step ? <Check className="h-3 w-3" /> : i + 1}
              </span>
              <span>{label}</span>
              {i < 2 ? <span className="documents-wizard__step-rule" /> : null}
            </li>
          ))}
        </ol>

        {step === 0 ? (
          <div className="documents-wizard__formats">
            {type.formats.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFormat(f)}
                className={`documents-wizard__format ${format?.id === f.id ? "is-selected" : ""}`}
                aria-pressed={format?.id === f.id}
              >
                <div className="documents-wizard__format-heading">
                  <span>{f.label}</span>
                  <span className="documents-wizard__format-check">
                    {format?.id === f.id ? <Check aria-hidden="true" /> : null}
                  </span>
                </div>
                <p>{f.hint}</p>
              </button>
            ))}
          </div>
        ) : null}

        {step === 0 ? (
          <fieldset className="documents-wizard__page-setup">
            <legend>Page setup</legend>
            <div className="documents-wizard__page-field">
              <Label htmlFor="doc-pages">Number of pages</Label>
              <Input
                id="doc-pages"
                type="number"
                inputMode="numeric"
                min={MIN_PAGES}
                max={MAX_PAGES}
                step={1}
                value={pagesInput}
                onChange={(e) => setPagesInput(e.target.value)}
                onBlur={() => {
                  if (!pagesInput.trim()) return;
                  const n = Math.round(Number(pagesInput));
                  if (Number.isFinite(n))
                    setPagesInput(String(Math.min(MAX_PAGES, Math.max(MIN_PAGES, n))));
                }}
                aria-invalid={!pagesValid}
                aria-describedby="doc-pages-hint"
              />
              <p
                id="doc-pages-hint"
                className={`text-xs ${pagesValid ? "text-muted-foreground" : "text-destructive"}`}
              >
                {pagesValid
                  ? `Between ${MIN_PAGES} and ${MAX_PAGES} pages. The AI writes to fit this length.`
                  : `Enter a whole number from ${MIN_PAGES} to ${MAX_PAGES}.`}
              </p>
            </div>
            <div className="documents-wizard__page-field">
              <span className="documents-wizard__field-label" id="doc-paper-label">
                Paper size
              </span>
              <div
                className="documents-wizard__choice-row"
                role="radiogroup"
                aria-labelledby="doc-paper-label"
              >
                {PAPER_SIZES.map((size) => (
                  <button
                    key={size.id}
                    type="button"
                    role="radio"
                    aria-checked={paper === size.id}
                    className={`documents-wizard__choice ${paper === size.id ? "is-selected" : ""}`}
                    onClick={() => setPaper(size.id)}
                  >
                    {size.label}
                    <span>
                      {size.width} × {size.height}
                    </span>
                  </button>
                ))}
                <button
                  type="button"
                  role="radio"
                  aria-checked={paper === "custom"}
                  className={`documents-wizard__choice ${paper === "custom" ? "is-selected" : ""}`}
                  onClick={() => setPaper("custom")}
                >
                  Custom
                  <span>width × height</span>
                </button>
              </div>
              {paper === "custom" ? (
                <div className="documents-wizard__custom-size">
                  <label>
                    <span>Width (mm)</span>
                    <Input
                      type="number"
                      inputMode="decimal"
                      min={CUSTOM_MIN_MM}
                      max={CUSTOM_MAX_MM}
                      value={customWidth}
                      aria-invalid={!inMmRange(customWidth)}
                      onChange={(e) => setCustomWidth(e.target.value)}
                    />
                  </label>
                  <span aria-hidden="true">×</span>
                  <label>
                    <span>Height (mm)</span>
                    <Input
                      type="number"
                      inputMode="decimal"
                      min={CUSTOM_MIN_MM}
                      max={CUSTOM_MAX_MM}
                      value={customHeight}
                      aria-invalid={!inMmRange(customHeight)}
                      onChange={(e) => setCustomHeight(e.target.value)}
                    />
                  </label>
                  <p
                    className={`text-xs ${paperValid ? "text-muted-foreground" : "text-destructive"}`}
                  >
                    {paperValid
                      ? "Enter the sheet size in millimetres."
                      : `Width and height must each be ${CUSTOM_MIN_MM} to ${CUSTOM_MAX_MM} mm.`}
                  </p>
                </div>
              ) : null}
            </div>
            <div className="documents-wizard__page-field">
              <span className="documents-wizard__field-label" id="doc-orientation-label">
                Orientation
              </span>
              <div
                className="documents-wizard__choice-row"
                role="radiogroup"
                aria-labelledby="doc-orientation-label"
              >
                {(["portrait", "landscape"] as const).map((value) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={orientation === value}
                    className={`documents-wizard__choice ${orientation === value ? "is-selected" : ""}`}
                    onClick={() => setOrientation(value)}
                  >
                    <span
                      aria-hidden="true"
                      className={`documents-wizard__sheet-icon documents-wizard__sheet-icon--${value}`}
                    />
                    {value === "portrait" ? "Portrait" : "Landscape"}
                  </button>
                ))}
              </div>
            </div>
          </fieldset>
        ) : null}

        {step === 2 ? (
          <div className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="doc-title">Title</Label>
              <Input
                id="doc-title"
                value={title}
                onChange={(e) => {
                  setTitleTouched(true);
                  setTitle(e.target.value);
                }}
                placeholder="e.g. A Deep Learning Approach to Crop Disease Detection"
              />
              <p className="text-xs text-muted-foreground">
                Pre-filled from your project — edit it to the final paper title.
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="doc-venue">Conference / journal / university</Label>
                <Input
                  id="doc-venue"
                  value={venue}
                  onChange={(e) => setVenue(e.target.value)}
                  placeholder="Optional"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="doc-keywords">Keywords</Label>
                <Input
                  id="doc-keywords"
                  value={keywords}
                  onChange={(e) => setKeywords(e.target.value)}
                  placeholder="Comma separated (optional)"
                />
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Label className="flex items-center gap-2">
                  <Users className="h-4 w-4" /> Members
                </Label>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setAuthors((prev) => [...prev, emptyAuthor()])}
                >
                  <Plus className="mr-1 h-3.5 w-3.5" /> Add member
                </Button>
              </div>
              {authors.map((author, i) => (
                <div key={i} className="panel space-y-3 p-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Input
                      value={author.name}
                      onChange={(e) => setAuthor(i, { name: e.target.value })}
                      placeholder="Full name"
                    />
                    <Input
                      value={author.role}
                      onChange={(e) => setAuthor(i, { role: e.target.value })}
                      placeholder="Role (author, guide, co-author)"
                    />
                    <Input
                      value={author.affiliation}
                      onChange={(e) => setAuthor(i, { affiliation: e.target.value })}
                      placeholder="Department, college / university"
                    />
                    <Input
                      value={author.email}
                      onChange={(e) => setAuthor(i, { email: e.target.value })}
                      placeholder="Email"
                    />
                  </div>
                  {authors.length > 1 ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setAuthors((prev) => prev.filter((_, idx) => idx !== i))}
                    >
                      <Trash2 className="mr-1 h-3.5 w-3.5" /> Remove
                    </Button>
                  ) : null}
                </div>
              ))}
            </div>

            <div className="space-y-2">
              <Label htmlFor="doc-notes">Anything the AI should know?</Label>
              <Textarea
                id="doc-notes"
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional — emphasis, page limit, results to highlight…"
              />
            </div>
          </div>
        ) : null}

        {step === 1 ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              This project is always used as the source. You can also import up to 3 of your other
              projects so the document covers them too.
            </p>
            <div className="max-h-64 space-y-2 overflow-y-auto">
              {(projects.data ?? [])
                .filter((p) => p.id !== projectId)
                .map((p) => {
                  const checked = imported.includes(p.id);
                  return (
                    <label
                      key={p.id}
                      className="flex cursor-pointer items-center gap-3 rounded-lg border border-border p-3 text-sm"
                    >
                      <Checkbox
                        checked={checked}
                        onCheckedChange={(v) =>
                          setImported((prev) =>
                            v
                              ? prev.length >= 3
                                ? prev
                                : [...prev, p.id]
                              : prev.filter((id) => id !== p.id),
                          )
                        }
                      />
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{p.name}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {p.description ?? "No description"}
                        </span>
                      </span>
                    </label>
                  );
                })}
              {(projects.data ?? []).filter((p) => p.id !== projectId).length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  You have no other projects to import.
                </p>
              ) : null}
            </div>
          </div>
        ) : null}

        <CreditBreakdown importedCount={imported.length} />

        <DialogFooter className="documents-wizard__footer gap-2 sm:justify-between">
          <Button
            variant="ghost"
            onClick={() => (step === 0 ? onClose() : setStep((s) => s - 1))}
            disabled={run.isPending}
          >
            {step === 0 ? (
              "Cancel"
            ) : (
              <>
                <ArrowLeft className="mr-1 h-4 w-4" /> Back
              </>
            )}
          </Button>
          {step < 2 ? (
            <Button
              disabled={!canContinue}
              onClick={() => (step === 1 ? goToDetails() : setStep((s) => s + 1))}
            >
              Continue <ArrowRight className="ml-1 h-4 w-4" />
            </Button>
          ) : (
            <Button disabled={run.isPending || !canGenerate} onClick={() => run.mutate()}>
              {run.isPending ? (
                <>
                  <Loader2 className="mr-1 h-4 w-4 animate-spin" /> Writing your document…
                </>
              ) : (
                <>
                  <Sparkles className="mr-1 h-4 w-4" /> Generate document
                </>
              )}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* Viewer: rendered paper, manual + AI editing, LaTeX and score check   */
/* ------------------------------------------------------------------ */

function scoreTone(value: number, invert = true) {
  const good = invert ? value <= 35 : value >= 70;
  const mid = invert ? value <= 65 : value >= 45;
  return good ? "text-success" : mid ? "text-warning" : "text-destructive";
}

function ScoreCard({
  label,
  value,
  invert,
  hint,
}: {
  label: string;
  value: number;
  invert?: boolean;
  hint: string;
}) {
  const pct = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div className="panel p-4">
      <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
        {label}
      </p>
      <p className={`mt-2 font-display text-3xl ${scoreTone(pct, invert)}`}>
        {pct}
        <span className="text-base text-muted-foreground">/100</span>
      </p>
      <MeterBar
        className="mt-3"
        value={pct}
        tone={
          (invert ? pct <= 35 : pct >= 70)
            ? "primary"
            : (invert ? pct <= 65 : pct >= 45)
              ? "warning"
              : "danger"
        }
      />
      <p className="mt-2 text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

function DocumentViewer({
  doc: initial,
  onClose,
  onSaved,
}: {
  doc: GeneratedDocument;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [doc, setDoc] = useState(initial);
  const [title, setTitle] = useState(initial.title);
  const [sections, setSections] = useState<DocSection[]>(initial.sections);
  // Bumped when the document is replaced from outside the editor (e.g. an AI revision).
  const [editorVersion, setEditorVersion] = useState(0);
  const [latex, setLatex] = useState(initial.latex ?? "");
  const [dirty, setDirty] = useState(false);
  const [copied, setCopied] = useState(false);
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [exportingFormat, setExportingFormat] = useState<"pdf" | "word" | "text" | "latex" | null>(
    null,
  );
  const closeDownloadTimer = useRef<number | null>(null);
  const [askOpen, setAskOpen] = useState(false);
  const [instructions, setInstructions] = useState("");
  const [focusSection, setFocusSection] = useState("");

  useEffect(
    () => () => {
      if (closeDownloadTimer.current !== null) window.clearTimeout(closeDownloadTimer.current);
    },
    [],
  );

  const parsedAnalysis = (() => {
    const raw = doc.meta?.["analysis"];
    if (!raw) return null;
    try {
      return JSON.parse(raw) as DocumentAnalysis;
    } catch {
      return null;
    }
  })();
  const [analysis, setAnalysis] = useState<DocumentAnalysis | null>(parsedAnalysis);

  const save = useServerFn(updateDocument);
  const revise = withMeter("revise_document", useServerFn(reviseDocument));
  const analyze = withMeter("analyze_document", useServerFn(analyzeDocument));
  const auditRefs = withMeter("audit_references", useServerFn(auditReferences));
  const fixRefs = useServerFn(applyReferenceFixes);
  const [refAudit, setRefAudit] = useState<ReferenceAudit | null>(() => storedAudit(initial.meta));

  const apply = (next: GeneratedDocument) => {
    setDoc(next);
    setTitle(next.title);
    setSections(next.sections);
    setEditorVersion((v) => v + 1);
    setLatex(next.latex ?? "");
    setDirty(false);
    onSaved();
  };

  const saveEdits = useMutation({
    mutationFn: () =>
      save({ data: { id: doc.id, title: title.trim(), sections, latex: latex || null } }),
    onSuccess: (next) => {
      apply(next);
      toast.success("Changes saved.");
    },
    onError: (e: unknown) =>
      toast.error(e instanceof Error ? e.message : "Your changes couldn't be saved."),
  });

  const askAi = useMutation({
    mutationFn: () =>
      revise({
        data: { id: doc.id, instructions: instructions.trim(), sectionHeading: focusSection },
      }),
    onSuccess: (next) => {
      apply(next);
      setAskOpen(false);
      setInstructions("");
      setAnalysis(null);
      toast.success("The paper has been revised.");
    },
    onError: (e: unknown) =>
      toast.error(e instanceof Error ? e.message : "The revision failed. Please try again."),
  });

  const runScore = useMutation({
    mutationFn: () => analyze({ data: { id: doc.id } }),
    onSuccess: (result) => setAnalysis(result),
    onError: (e: unknown) =>
      toast.error(e instanceof Error ? e.message : "The check couldn't be completed."),
  });

  const checkRefs = useMutation({
    mutationFn: () => auditRefs({ data: { id: doc.id } }),
    onSuccess: (result) => {
      setRefAudit(result);
      onSaved();
    },
    onError: (e: unknown) =>
      toast.error(e instanceof Error ? e.message : "The references couldn't be checked."),
  });

  const correctRefs = useMutation({
    mutationFn: () => fixRefs({ data: { id: doc.id } }),
    onSuccess: (next) => {
      apply(next);
      setRefAudit(storedAudit(next.meta));
      toast.success("References corrected.");
    },
    onError: (e: unknown) =>
      toast.error(e instanceof Error ? e.message : "The references couldn't be corrected."),
  });

  const fileNameBase =
    title
      .trim()
      .replace(/[^a-z0-9]+/gi, "-")
      .replace(/^-|-$/g, "")
      .toLowerCase() || "project-paper";

  const downloadBlob = (blob: Blob, extension: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${fileNameBase}.${extension}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const references = storedReferences(doc.meta);
  const referenceLines = references.map((ref) => formatReference(ref, referenceStyle(doc.format)));
  const fullText = [
    title,
    ...doc.authors.map((author) =>
      [author.name, author.affiliation, author.email, author.role].filter(Boolean).join(" | "),
    ),
    "",
    ...sections.flatMap((section) => [section.heading, section.body, ""]),
    ...(referenceLines.length ? ["References", ...referenceLines] : []),
  ].join("\n");

  const exportAs = async (format: "pdf" | "word" | "text" | "latex") => {
    setExportingFormat(format);
    try {
      if (format === "text") {
        downloadBlob(new Blob([fullText], { type: "text/plain;charset=utf-8" }), "txt");
        return;
      }

      if (format === "latex") {
        if (!latex) return;
        downloadBlob(new Blob([latex], { type: "application/x-tex;charset=utf-8" }), "tex");
        return;
      }

      if (format === "pdf") {
        const pdfMake = (await import("pdfmake/build/pdfmake")).default as any;
        const vfs = await import("pdfmake/build/vfs_fonts");
        pdfMake.vfs = (vfs as any).pdfMake?.vfs ?? (vfs as any).default?.vfs ?? vfs;
        const content: any[] = [{ text: title, style: "title" }];
        for (const author of doc.authors) {
          const byline = [author.name, author.affiliation, author.email, author.role]
            .filter(Boolean)
            .join(" · ");
          if (byline) content.push({ text: byline, style: "byline" });
        }
        for (const section of sections) {
          content.push({ text: section.heading, style: "sectionHeading", margin: [0, 14, 0, 5] });
          const rich = section.html ? parseRichHtml(section.html) : [];
          if (!rich.length) {
            content.push({ text: section.body, style: "body" });
            continue;
          }
          for (const block of rich) {
            const runs = block.runs.map((run) => ({
              text: run.text,
              bold: run.bold || block.tag === "h3" || block.tag === "h4",
              italics: run.italic || block.tag === "quote",
              decoration: run.underline ? "underline" : run.strike ? "lineThrough" : undefined,
              color: run.color,
              background: run.highlight,
              fontSize: run.sizePt,
            }));
            const marker =
              block.tag === "li" ? [{ text: block.ordered ? `${block.index}. ` : "• " }] : [];
            content.push({
              text: [...marker, ...runs],
              style: "body",
              alignment: block.align,
              margin: [
                block.tag === "li" || block.tag === "quote" ? 14 + (block.depth ?? 0) * 12 : 0,
                block.tag === "h3" ? 8 : 0,
                0,
                5,
              ],
            });
          }
        }
        if (referenceLines.length) {
          content.push({ text: "References", style: "sectionHeading", margin: [0, 14, 0, 5] });
          for (const line of referenceLines) {
            content.push({ text: line, fontSize: 8.5, margin: [0, 0, 0, 3] });
          }
        }
        const pdf = pdfMake.createPdf({
          pageSize: paperFromMeta(doc.meta).pdf,
          pageOrientation: paperOrientation(doc.meta?.["orientation"]),
          pageMargins: [58, 60, 58, 60],
          content,
          styles: {
            title: { fontSize: 20, bold: true, alignment: "center", margin: [0, 0, 0, 14] },
            byline: { fontSize: 9, alignment: "center", color: "#5b6472", margin: [0, 0, 0, 4] },
            sectionHeading: { fontSize: 12, bold: true, color: "#182238" },
            body: { fontSize: 10, lineHeight: 1.35 },
          },
          defaultStyle: { font: "Roboto" },
        });
        pdf.download(`${fileNameBase}.pdf`);
        return;
      }

      const { default: JSZip } = await import("jszip");
      const zip = new JSZip();
      const parts = buildDocx({
        title,
        authors: doc.authors,
        sections,
        keywords,
        references: referenceLines,
        format: doc.format,
        pageTwips: sheetPaper.twips,
        orientation: sheetOrientation,
      });
      for (const [path, content] of Object.entries(parts)) zip.file(path, content);
      const blob = await zip.generateAsync({
        type: "blob",
        mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      });
      downloadBlob(blob, "docx");
    } catch (error) {
      toast.error(
        error instanceof Error
          ? `Couldn't create that file: ${error.message}`
          : "Couldn't create that file. Please try again.",
      );
    } finally {
      setExportingFormat(null);
    }
  };

  const openDownloadMenu = () => {
    if (closeDownloadTimer.current !== null) window.clearTimeout(closeDownloadTimer.current);
    setDownloadOpen(true);
  };

  const scheduleDownloadMenuClose = () => {
    if (closeDownloadTimer.current !== null) window.clearTimeout(closeDownloadTimer.current);
    closeDownloadTimer.current = window.setTimeout(() => setDownloadOpen(false), 180);
  };

  const copyLatex = async () => {
    try {
      await navigator.clipboard.writeText(latex);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      toast.error("Copying isn't available in this browser.");
    }
  };

  const keywords = doc.meta?.["keywords"];
  const sheetPaper = paperFromMeta(doc.meta);
  const sheetOrientation = paperOrientation(doc.meta?.["orientation"]);

  return (
    <Dialog open onOpenChange={(v) => (v ? null : onClose())}>
      <DialogContent
        overlayClassName="documents-viewer-overlay"
        className="documents-viewer flex h-[min(92dvh,58rem)] max-h-[92dvh] w-[min(86rem,calc(100vw-2rem))] max-w-none flex-col gap-0 overflow-hidden rounded-3xl border p-0 shadow-2xl sm:max-w-none"
      >
        <DialogHeader className="shrink-0 border-b border-border/80 px-6 py-5 pr-14 text-left sm:px-8">
          <DialogTitle className="pr-8">{title}</DialogTitle>
          <DialogDescription className="text-sm leading-relaxed">
            {doc.meta?.["doc_type_label"] ?? doc.doc_type} ·{" "}
            {doc.meta?.["format_label"] ?? doc.format}
            {doc.authors.length ? ` · ${doc.authors.map((a) => a.name).join(", ")}` : ""}
          </DialogDescription>
        </DialogHeader>

        <Tabs
          defaultValue="paper"
          className="documents-viewer__tabs flex min-h-0 flex-1 flex-col gap-0"
        >
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border/80 px-6 py-3 sm:px-8">
            <TabsList className="h-10 rounded-full border border-border bg-muted/70 p-1">
              <TabsTrigger value="paper">Paper</TabsTrigger>
              <TabsTrigger value="edit">Edit</TabsTrigger>
              <TabsTrigger value="latex">LaTeX</TabsTrigger>
              <TabsTrigger value="references">References</TabsTrigger>
              <TabsTrigger value="score">Score</TabsTrigger>
            </TabsList>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => setAskOpen(true)}>
                <Wand2 className="mr-1 h-3.5 w-3.5" /> Ask AI to edit
              </Button>
              <div onMouseEnter={openDownloadMenu} onMouseLeave={scheduleDownloadMenuClose}>
                <DropdownMenu modal={false} open={downloadOpen} onOpenChange={setDownloadOpen}>
                  <DropdownMenuTrigger asChild>
                    <Button
                      size="sm"
                      variant="default"
                      aria-label="Download document"
                      onPointerDown={(e) => {
                        // Hover already opens the menu; a click must not toggle it shut again.
                        if (downloadOpen) e.preventDefault();
                      }}
                    >
                      <Download className="mr-1 h-3.5 w-3.5" />
                      Download
                      <ChevronDown className="ml-1 h-3.5 w-3.5" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align="end"
                    sideOffset={6}
                    className="documents-download-menu"
                    onMouseEnter={openDownloadMenu}
                    onMouseLeave={scheduleDownloadMenuClose}
                  >
                    <DropdownMenuItem
                      disabled={exportingFormat !== null}
                      onSelect={() => void exportAs("pdf")}
                    >
                      <FileText className="h-4 w-4 text-destructive" />
                      PDF (.pdf)
                      {exportingFormat === "pdf" && (
                        <Loader2 className="ml-auto h-3.5 w-3.5 animate-spin" />
                      )}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      disabled={exportingFormat !== null}
                      onSelect={() => void exportAs("word")}
                    >
                      <FileText className="h-4 w-4 text-primary" />
                      Word (.docx)
                      {exportingFormat === "word" && (
                        <Loader2 className="ml-auto h-3.5 w-3.5 animate-spin" />
                      )}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      disabled={exportingFormat !== null}
                      onSelect={() => void exportAs("text")}
                    >
                      <FileText className="h-4 w-4 text-muted-foreground" />
                      Plain text (.txt)
                      {exportingFormat === "text" && (
                        <Loader2 className="ml-auto h-3.5 w-3.5 animate-spin" />
                      )}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      disabled={!latex || exportingFormat !== null}
                      onSelect={() => void exportAs("latex")}
                    >
                      <Download className="h-4 w-4" />
                      LaTeX source (.tex)
                      {exportingFormat === "latex" && (
                        <Loader2 className="ml-auto h-3.5 w-3.5 animate-spin" />
                      )}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>
          </div>

          {/* Rendered paper — typeset like the real template */}
          <TabsContent
            value="paper"
            className="documents-viewer__tab-panel mt-0 min-h-0 flex-1 overflow-auto p-5 sm:p-8"
          >
            <div className="documents-viewer__paper-stage min-h-full rounded-2xl p-4 sm:p-8">
              <PaperSheet
                title={title}
                authors={doc.authors}
                keywords={keywords}
                sections={sections}
                references={referenceLines}
                paperWidth={sheetOrientation === "landscape" ? sheetPaper.height : sheetPaper.width}
                paperHeight={
                  sheetOrientation === "landscape" ? sheetPaper.width : sheetPaper.height
                }
                twoColumn={isTwoColumn(doc.format)}
              />
            </div>
          </TabsContent>

          {/* Manual editing */}
          <TabsContent
            value="edit"
            className="documents-viewer__tab-panel mt-0 min-h-0 flex-1 space-y-5 overflow-auto px-6 py-5 sm:px-8"
          >
            <DocumentEditor
              key={`${doc.id}:${editorVersion}`}
              title={title}
              onTitleChange={(value) => {
                setTitle(value);
                setDirty(true);
              }}
              initialHtml={sectionsToEditorHtml(sections)}
              onChange={(html) => {
                const next = editorHtmlToSections(html);
                if (next.length) setSections(next);
                setDirty(true);
              }}
            />
            <div className="sticky bottom-0 -mx-6 flex justify-end gap-2 border-t border-border/80 bg-background/95 px-6 py-3 backdrop-blur sm:-mx-8 sm:px-8">
              <Button disabled={!dirty || saveEdits.isPending} onClick={() => saveEdits.mutate()}>
                {saveEdits.isPending ? (
                  <>
                    <Loader2 className="mr-1 h-4 w-4 animate-spin" /> Saving…
                  </>
                ) : (
                  <>
                    <Save className="mr-1 h-4 w-4" /> Save changes
                  </>
                )}
              </Button>
            </div>
          </TabsContent>

          <TabsContent
            value="latex"
            className="documents-viewer__tab-panel mt-0 min-h-0 flex-1 overflow-auto px-6 py-5 sm:px-8"
          >
            <div className="mb-3 flex justify-end">
              <Button size="sm" variant="outline" disabled={!latex} onClick={copyLatex}>
                {copied ? (
                  <>
                    <Check className="mr-1 h-3.5 w-3.5 text-success" /> Copied
                  </>
                ) : (
                  <>
                    <Copy className="mr-1 h-3.5 w-3.5" /> Copy LaTeX
                  </>
                )}
              </Button>
            </div>
            {latex ? (
              <CodeBlock code={latex} filename="main.tex" language="latex" />
            ) : (
              <p className="text-sm text-muted-foreground">No LaTeX source was generated.</p>
            )}
          </TabsContent>

          <TabsContent
            value="references"
            className="documents-viewer__tab-panel mt-0 min-h-0 flex-1 overflow-auto px-6 py-5 sm:px-8"
          >
            <ReferenceAuditPanel
              title={title}
              references={references}
              style={referenceStyle(doc.format)}
              audit={refAudit}
              stale={
                refAudit !== null &&
                refAudit.fingerprint !== auditFingerprint(doc.sections, references)
              }
              unsaved={dirty}
              checking={checkRefs.isPending}
              applying={correctRefs.isPending}
              onCheck={() => checkRefs.mutate()}
              onApply={() => correctRefs.mutate()}
            />
          </TabsContent>

          {/* Explicit originality / AI score check */}
          <TabsContent
            value="score"
            className="documents-viewer__tab-panel mt-0 min-h-0 flex-1 space-y-4 overflow-auto px-6 py-5 sm:px-8"
          >
            <div className="panel flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6">
              <div>
                <p className="font-medium">AI &amp; plagiarism check</p>
                <p className="text-xs text-muted-foreground">
                  Heuristic estimate of AI-likeness, plagiarism risk and how relevant the paper is
                  to your project.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  disabled={dirty || askAi.isPending || runScore.isPending}
                  onClick={() => {
                    setInstructions(naturalWritingInstructions(analysis));
                    setFocusSection("");
                    setAskOpen(true);
                  }}
                >
                  <Wand2 className="mr-1 h-4 w-4" /> Reduce AI score
                </Button>
              <Button disabled={runScore.isPending || dirty || askAi.isPending} onClick={() => runScore.mutate()}>
                {runScore.isPending ? (
                  <>
                    <Loader2 className="mr-1 h-4 w-4 animate-spin" /> Checking…
                  </>
                ) : (
                  <>
                    <ShieldCheck className="mr-1 h-4 w-4" /> Calculate score
                  </>
                )}
              </Button>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Improve clarity and reduce repetitive phrasing while preserving facts and citations.
              Review the instructions before applying. Revisions use AI credits; a lower score
              is not guaranteed. Calculate the score again after revising.
              {dirty ? " Save your changes first." : ""}
            </p>

            {analysis ? (
              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-3">
                  <ScoreCard
                    label="AI score"
                    value={analysis.ai_score}
                    invert
                    hint="Lower reads more human."
                  />
                  <ScoreCard
                    label="Plagiarism risk"
                    value={analysis.plagiarism_score}
                    invert
                    hint="Lower means more original phrasing."
                  />
                  <ScoreCard
                    label="Project relevance"
                    value={analysis.relevance_score}
                    hint="Higher means closer to your project."
                  />
                </div>
                <p className="panel p-4 text-sm text-muted-foreground">{analysis.verdict}</p>
                {[
                  { title: "Why it reads as AI", items: analysis.ai_reasons },
                  { title: "Plagiarism risk factors", items: analysis.plagiarism_reasons },
                  { title: "How to improve", items: analysis.suggestions },
                ]
                  .filter((g) => (g.items ?? []).length > 0)
                  .map((group) => (
                    <div key={group.title} className="panel p-4">
                      <p className="text-sm font-medium">{group.title}</p>
                      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                        {group.items.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                <p className="text-xs text-muted-foreground">
                  Checked {new Date(analysis.checked_at).toLocaleString()}. These scores are an AI
                  estimate, not an official integrity report.
                </p>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                Run the check when you're ready — it costs credits, so it only runs when you ask.
              </p>
            )}
          </TabsContent>
        </Tabs>

        {askOpen ? (
          <Dialog open onOpenChange={(v) => (v ? null : setAskOpen(false))}>
            <DialogContent
              overlayClassName="documents-ai-overlay"
              className="documents-ai-dialog w-[min(34rem,calc(100vw-2rem))] gap-5 rounded-3xl border p-6 shadow-2xl sm:max-w-lg sm:p-7"
            >
              <DialogHeader>
                <DialogTitle>Ask AI to edit</DialogTitle>
                <DialogDescription>
                  Describe the change — the AI rewrites the paper and the LaTeX for you.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="ai-focus">Focus (optional)</Label>
                  <select
                    id="ai-focus"
                    value={focusSection}
                    onChange={(e) => setFocusSection(e.target.value)}
                    className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm"
                  >
                    <option value="">Whole document</option>
                    {sections.map((s) => (
                      <option key={s.heading} value={s.heading}>
                        {s.heading}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="ai-instructions">What should change?</Label>
                  <Textarea
                    id="ai-instructions"
                    rows={5}
                    value={instructions}
                    onChange={(e) => setInstructions(e.target.value)}
                    placeholder="e.g. Expand the results section with the accuracy numbers and make the abstract shorter."
                  />
                </div>
              </div>
              <DialogFooter>
                <Button
                  variant="ghost"
                  onClick={() => setAskOpen(false)}
                  disabled={askAi.isPending}
                >
                  Cancel
                </Button>
                <Button
                  disabled={askAi.isPending || instructions.trim().length < 3}
                  onClick={() => askAi.mutate()}
                >
                  {askAi.isPending ? (
                    <>
                      <Loader2 className="mr-1 h-4 w-4 animate-spin" /> Revising…
                    </>
                  ) : (
                    <>
                      <Wand2 className="mr-1 h-4 w-4" /> Apply change
                    </>
                  )}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
