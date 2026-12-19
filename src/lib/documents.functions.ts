import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { generateJson, obj, str, strArray } from "@/lib/ai.server";
import { referenceStyle, settleLatex, storedReferences, type DocReference } from "@/lib/references";
import {
  findVerifiedReferences,
  minimumReferences,
  settleCitations,
} from "@/lib/references.server";
import { authorSchema, projectSource, sectionSchema } from "@/lib/document-source";
import {
  DOC_TYPES,
  MAX_PAGES,
  MIN_PAGES,
  resolvePaper,
  CUSTOM_MAX_MM,
  CUSTOM_MIN_MM,
  wordsPerPage,
} from "@/lib/doc-templates";

export interface DocAuthor {
  name: string;
  affiliation: string;
  email: string;
  role: string;
}

export interface DocSection {
  heading: string;
  body: string;
  /** Formatted content from the document editor; body stays its plain text. */
  html?: string;
}

export interface GeneratedDocument {
  id: string;
  project_id: string | null;
  doc_type: string;
  format: string;
  title: string;
  authors: DocAuthor[];
  meta: Record<string, string>;
  sections: DocSection[];
  latex: string | null;
  status: string;
  created_at: string;
  updated_at: string;
}

export const listDocuments = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ projectId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }): Promise<GeneratedDocument[]> => {
    const { data: rows, error } = await context.supabase
      .from("documents")
      .select("*")
      .eq("project_id", data.projectId)
      .order("created_at", { ascending: false });
    if (error) {
      console.error("documents list failed", error);
      throw new Error("We couldn't load your documents.");
    }
    return (rows ?? []) as unknown as GeneratedDocument[];
  });

export const deleteDocument = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("documents").delete().eq("id", data.id);
    if (error) throw new Error("That document couldn't be deleted.");
    return { ok: true };
  });

/**
 * Writes a full academic document from the student's project data and renders
 * it into the LaTeX class of the chosen template (IEEE, ACM, Springer, …).
 */
export const generateDocument = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        projectId: z.string().uuid(),
        docType: z.string().min(2).max(40),
        docTypeLabel: z.string().min(2).max(80),
        format: z.string().min(2).max(40),
        formatLabel: z.string().min(2).max(120),
        formatBrief: z.string().max(600).default(""),
        title: z.string().trim().min(3).max(300),
        authors: z.array(authorSchema).min(1).max(8),
        venue: z.string().trim().max(200).default(""),
        keywords: z.string().trim().max(300).default(""),
        notes: z.string().trim().max(2000).default(""),
        importedProjectIds: z.array(z.string().uuid()).max(3).default([]),
        pageCount: z.number().int().min(MIN_PAGES).max(MAX_PAGES),
        paperSize: z.enum(["a4", "letter", "legal", "custom"]),
        customWidthMm: z.number().min(CUSTOM_MIN_MM).max(CUSTOM_MAX_MM).optional(),
        customHeightMm: z.number().min(CUSTOM_MIN_MM).max(CUSTOM_MAX_MM).optional(),
        orientation: z.enum(["portrait", "landscape"]),
      })
      .parse(input),
  )
  .handler(async ({ data: input, context }): Promise<GeneratedDocument> => {
    // Labels and briefs come only from the server-side template catalog, never the caller.
    const docType = DOC_TYPES.find((t) => t.id === input.docType);
    const docFormat = docType?.formats.find((f) => f.id === input.format);
    if (!docType || !docFormat) throw new Error("Unknown document type or format.");
    const data = {
      ...input,
      docTypeLabel: docType.label,
      formatLabel: docFormat.label,
      formatBrief: docFormat.brief ?? "",
    };
    const supabase = context.supabase as unknown as {
      from: (t: string) => ReturnType<typeof context.supabase.from>;
    };

    const primary = await projectSource(supabase, data.projectId);
    if (!primary) throw new Error("Project not found.");
    const imported = (
      await Promise.all(
        data.importedProjectIds
          .filter((id) => id !== data.projectId)
          .map((id) => projectSource(supabase, id)),
      )
    ).filter((v): v is string => Boolean(v));

    const authorLine = data.authors
      .map(
        (a) =>
          `${a.name} (${a.role || "Author"}${a.affiliation ? `, ${a.affiliation}` : ""}${a.email ? `, ${a.email}` : ""})`,
      )
      .join("; ");

    if (data.paperSize === "custom" && !(data.customWidthMm && data.customHeightMm)) {
      throw new Error("Enter a width and height for the custom paper size.");
    }
    const paper = resolvePaper(data.paperSize, data.customWidthMm, data.customHeightMm);
    const targetWords = data.pageCount * wordsPerPage(data.orientation);
    const pageLine = `${data.pageCount} page${data.pageCount === 1 ? "" : "s"} on ${paper.label} ${data.orientation} paper (about ${targetWords} words in total)`;

    // References are found and checked before writing, so the model can only cite real works.
    const wantedRefs = minimumReferences(data.docType, data.pageCount);
    const sources = await findVerifiedReferences({
      title: data.title,
      keywords: data.keywords,
      want: Math.min(30, wantedRefs * 2),
    });
    // Citations are a priority, but a topic with no checked sources still gets
    // written: it simply has no references rather than failing.
    const minRefs = Math.min(wantedRefs, sources.length);
    const style = referenceStyle(data.format);
    const sourceList = sources
      .map(
        (ref) =>
          `[${ref.n}] ${ref.authors.slice(0, 3).join(", ")}${ref.authors.length > 3 ? " et al." : ""} (${ref.year ?? "n.d."}). ${ref.title}. ${ref.venue}`,
      )
      .join("\n");

    const result = await generateJson<{
      title: string;
      sections: DocSection[];
      keywords: string[];
      latex: string;
    }>({
      usage: { userId: context.userId, projectId: data.projectId, feature: "generate_document" },
      name: "academic_document",
      instructions: `You are an academic writing assistant for students. You write a complete ${data.docTypeLabel} in the ${data.formatLabel} template. ${data.formatBrief}
Rules:
- RELEVANCE IS MANDATORY: every section must be about the student's actual project below — its problem, domain, tech stack, implementation steps, requirements, tests and results. Never write about a generic or different topic, and never invent results that contradict the data. If data is missing, extrapolate conservatively from what IS there and keep it on-topic.
- LENGTH IS MANDATORY: the finished document must fill ${pageLine}. Scale the number of sections and the depth of each one to fit that length; a 1-page document is a tight summary, a long one goes into full detail.
- Write full, publishable prose (not bullet fragments).
- WRITING STYLE: write the way a careful student author writes, in plain, specific language about this project. Vary sentence length and structure. Prefer concrete details (dataset names, numbers, design choices, trade-offs) over general claims. Avoid stock phrases and filler such as "delve", "crucial", "pivotal", "seamless", "robust", "leverage", "in today's fast-paced world", "it is important to note", "plays a vital role", "a testament to", "in conclusion, this paper has"; avoid starting many sentences with "Furthermore", "Moreover" or "Additionally"; avoid lists of three adjectives and hype. Use ordinary punctuation: no em dashes, use commas, full stops or brackets instead. Do not over-hedge or repeat the same point in different words.
${sources.length ? `- REFERENCES ARE MANDATORY: cite ONLY the numbered VERIFIED SOURCES given in the input, as [n] in the text (e.g. "[3]" or "[2, 5]"). Cite at least ${minRefs} different sources, each where it genuinely supports the sentence. Never cite, name or invent any other paper, author, statistic source or URL. Do NOT write a References or Bibliography section yourself; it is added automatically from the verified list.` : "- No verified sources were found for this topic: do NOT include any citations, reference numbers, author-year citations or a References section, and never invent sources."}
- Sections must follow the conventions of a ${data.docTypeLabel} in this template.
- The "latex" field must be a COMPLETE, compile-ready LaTeX document for Overleaf using the correct document class and preamble for ${data.formatLabel}, including title, authors with affiliations, abstract and all sections. Cite sources with \\cite{refN} where N is the verified source number, and end with an empty \\begin{thebibliography}{99}\\end{thebibliography} placeholder; it is filled automatically. Set the page with \\usepackage[${paper.latex}${data.orientation === "landscape" ? ",landscape" : ""}]{geometry} unless the document class already fixes the paper size. Escape LaTeX special characters properly.`,
      input: `Document type: ${data.docTypeLabel}
Template/format: ${data.formatLabel}
Working title: ${data.title}
Authors / members: ${authorLine}
Target length: ${pageLine}
Target venue: ${data.venue || "not specified"}
Author-supplied keywords: ${data.keywords || "none — propose your own"}
Extra instructions from the student: ${data.notes || "none"}

=== VERIFIED SOURCES (the only works you may cite) ===
${sourceList || "none found"}

=== PRIMARY PROJECT ===
${primary}
${imported.length ? `\n=== ADDITIONAL IMPORTED PROJECTS ===\n${imported.join("\n\n---\n\n")}` : ""}

Return the polished document.`,
      schema: obj({
        title: str,
        keywords: strArray,
        sections: {
          type: "array",
          items: obj({ heading: str, body: str }),
        },
        latex: str,
      }),
    });

    const written = result.sections.filter(
      (sec) =>
        !/^\s*(?:[ivx\d]+[.)]\s*)?(references?|bibliography|works cited)\s*$/i.test(sec.heading),
    );
    const settled = settleCitations(
      written.map((sec) => sec.body),
      sources,
      minRefs,
    );
    const sections = written.map((sec, i) => ({ ...sec, body: settled.texts[i] ?? sec.body }));
    const latex = settleLatex(result.latex, settled.map, settled.references, style);

    const { data: row, error } = await context.supabase
      .from("documents")
      .insert({
        user_id: context.userId,
        project_id: data.projectId,
        doc_type: data.docType,
        format: data.format,
        title: result.title || data.title,
        authors: data.authors as unknown as never,
        meta: {
          format_label: data.formatLabel,
          doc_type_label: data.docTypeLabel,
          venue: data.venue,
          keywords: (result.keywords ?? []).join(", ") || data.keywords,
          notes: data.notes,
          page_count: String(data.pageCount),
          paper_size: data.paperSize,
          ...(data.paperSize === "custom"
            ? {
                paper_width_mm: String(data.customWidthMm),
                paper_height_mm: String(data.customHeightMm),
              }
            : {}),
          orientation: data.orientation,
          references: JSON.stringify(settled.references),
        },
        sections: sections as unknown as never,
        latex,
        status: "ready",
      })
      .select("*")
      .single();

    if (error || !row) {
      console.error("document save failed", error);
      throw new Error("The document was written but couldn't be saved.");
    }
    return row as unknown as GeneratedDocument;
  });

/* ------------------------------------------------------------------ */
/* Manual edit, AI revision and originality analysis                    */
/* ------------------------------------------------------------------ */

/** Saves manual edits made in the on-site editor. */
export const updateDocument = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        title: z.string().trim().min(3).max(300),
        sections: z.array(sectionSchema).min(1).max(60),
        latex: z.string().max(200000).nullable().default(null),
      })
      .parse(input),
  )
  .handler(async ({ data, context }): Promise<GeneratedDocument> => {
    const { data: row, error } = await context.supabase
      .from("documents")
      .update({
        title: data.title,
        sections: data.sections as unknown as never,
        latex: data.latex,
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.id)
      .select("*")
      .single();
    if (error || !row) {
      console.error("document update failed", error);
      throw new Error("Your changes couldn't be saved.");
    }
    return row as unknown as GeneratedDocument;
  });

/** Rewrites the paper according to the student's instructions. */
export const reviseDocument = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        instructions: z.string().trim().min(3).max(4000),
        sectionHeading: z.string().trim().max(200).default(""),
      })
      .parse(input),
  )
  .handler(async ({ data, context }): Promise<GeneratedDocument> => {
    const { data: doc, error: loadError } = await context.supabase
      .from("documents")
      .select("*")
      .eq("id", data.id)
      .maybeSingle();
    if (loadError || !doc) throw new Error("Document not found.");

    const current = doc as unknown as GeneratedDocument;
    const source = current.project_id
      ? await projectSource(
          context.supabase as unknown as {
            from: (t: string) => ReturnType<typeof context.supabase.from>;
          },
          current.project_id,
        )
      : null;

    // Labels come from the server catalog, not stored (possibly caller-supplied) metadata.
    const reviseType = DOC_TYPES.find((t) => t.id === current.doc_type);
    const reviseTypeLabel = reviseType?.label ?? "document";
    const reviseFormatLabel =
      reviseType?.formats.find((f) => f.id === current.format)?.label ?? "selected";
    const currentRefs: DocReference[] = storedReferences(current.meta);
    const result = await generateJson<{ title: string; sections: DocSection[]; latex: string }>({
      usage: { userId: context.userId, projectId: current.project_id, feature: "revise_document" },
      name: "revised_document",
      instructions: `You revise an academic ${reviseTypeLabel} written in the ${reviseFormatLabel} template.
Rules:
- Apply the student's requested change faithfully; leave everything else intact.
- Keep the same plain, specific student writing style: varied sentences, no stock AI phrases, no em dashes.
- Keep the document strictly relevant to the student's real project data below — never drift to a different topic and never invent results that contradict it.
- Citations: keep the existing [n] citations and cite ONLY the numbered sources listed under CURRENT REFERENCES; never add, name or invent any other source, and never write a References section yourself. In LaTeX cite with \\cite{refN}.
- Return the COMPLETE document (all sections, not just the edited one) and a COMPLETE compile-ready LaTeX source matching the same document class.`,
      input: `Requested change: ${data.instructions}
${data.sectionHeading ? `Focus section: ${data.sectionHeading}` : "Focus: whole document"}

=== CURRENT DOCUMENT ===
Title: ${current.title}
${current.sections.map((s) => `## ${s.heading}\n${s.body}`).join("\n\n")}

=== CURRENT REFERENCES (the only works you may cite) ===
${currentRefs.map((ref) => `[${ref.n}] ${ref.title} (${ref.year ?? "n.d."})`).join("\n") || "none"}

=== CURRENT LATEX ===
${(current.latex ?? "").slice(0, 20000)}

${source ? `=== PROJECT DATA (source of truth) ===\n${source}` : ""}`,
      schema: obj({
        title: str,
        sections: { type: "array", items: obj({ heading: str, body: str }) },
        latex: str,
      }),
    });

    const { data: row, error } = await context.supabase
      .from("documents")
      .update({
        title: result.title || current.title,
        ...revisedWithReferences(result, currentRefs, current),
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.id)
      .select("*")
      .single();
    if (error || !row) throw new Error("The revision couldn't be saved.");
    return row as unknown as GeneratedDocument;
  });

export interface DocumentAnalysis {
  ai_score: number;
  plagiarism_score: number;
  relevance_score: number;
  verdict: string;
  ai_reasons: string[];
  plagiarism_reasons: string[];
  suggestions: string[];
  checked_at: string;
}

/** Explicit originality check: AI-likeness, plagiarism risk and project relevance. */
export const analyzeDocument = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }): Promise<DocumentAnalysis> => {
    const { data: doc, error } = await context.supabase
      .from("documents")
      .select("*")
      .eq("id", data.id)
      .maybeSingle();
    if (error || !doc) throw new Error("Document not found.");
    const current = doc as unknown as GeneratedDocument;
    const source = current.project_id
      ? await projectSource(
          context.supabase as unknown as {
            from: (t: string) => ReturnType<typeof context.supabase.from>;
          },
          current.project_id,
        )
      : null;

    const result = await generateJson<Omit<DocumentAnalysis, "checked_at">>({
      usage: { userId: context.userId, projectId: current.project_id, feature: "analyze_document" },
      name: "document_analysis",
      instructions: `You are an academic integrity reviewer. Score the submitted document on three 0-100 scales:
- ai_score: how likely the text reads as AI-generated (100 = certainly AI, 0 = certainly human).
- plagiarism_score: risk that passages resemble existing published text or boilerplate (100 = very high risk).
- relevance_score: how well the document matches the student's actual project data (100 = perfectly on-topic).
These are heuristic estimates from reading the text — say so plainly in the verdict. Give concrete, specific reasons and actionable suggestions.`,
      input: `=== DOCUMENT ===
Title: ${current.title}
${current.sections
  .map((s) => `## ${s.heading}\n${s.body}`)
  .join("\n\n")
  .slice(0, 24000)}

${source ? `=== STUDENT'S PROJECT DATA ===\n${source}` : "No project data available."}`,
      schema: obj({
        ai_score: { type: "number" },
        plagiarism_score: { type: "number" },
        relevance_score: { type: "number" },
        verdict: str,
        ai_reasons: strArray,
        plagiarism_reasons: strArray,
        suggestions: strArray,
      }),
    });

    const analysis: DocumentAnalysis = { ...result, checked_at: new Date().toISOString() };
    await context.supabase
      .from("documents")
      .update({
        meta: { ...(current.meta ?? {}), analysis: JSON.stringify(analysis) } as unknown as never,
      })
      .eq("id", data.id);
    return analysis;
  });

/** Keeps a revision's citations pointing at the document's checked references. */
function revisedWithReferences(
  result: { sections: DocSection[]; latex: string },
  refs: DocReference[],
  current: GeneratedDocument,
) {
  if (!refs.length) {
    return { sections: result.sections as unknown as never, latex: result.latex };
  }
  const written = result.sections.filter(
    (sec) =>
      !/^\s*(?:[ivx\d]+[.)]\s*)?(references?|bibliography|works cited)\s*$/i.test(sec.heading),
  );
  const settled = settleCitations(
    written.map((sec) => sec.body),
    refs,
    refs.length,
  );
  return {
    sections: written.map((sec, i) => ({
      ...sec,
      body: settled.texts[i] ?? sec.body,
    })) as unknown as never,
    latex: settleLatex(
      result.latex,
      settled.map,
      settled.references,
      referenceStyle(current.format),
    ),
    meta: {
      ...(current.meta ?? {}),
      references: JSON.stringify(settled.references),
    } as unknown as never,
  };
}
