/** Document types and their available formats/templates. */

export interface DocFormat {
  id: string;
  label: string;
  /** Short hint shown to the student. */
  hint: string;
  /** Extra guidance handed to the writer model. */
  brief: string;
}

export interface DocType {
  id: string;
  label: string;
  description: string;
  formats: DocFormat[];
}

export const DOC_TYPES: DocType[] = [
  {
    id: "research_paper",
    label: "Research Paper",
    description:
      "A full conference or journal paper written from your project: abstract, methodology, results and references.",
    formats: [
      {
        id: "ieee",
        label: "IEEE Conference (two-column)",
        hint: "Most common for engineering conferences",
        brief:
          "Use \\documentclass[conference]{IEEEtran} with two-column layout, IEEEkeywords, and IEEE-style numbered references.",
      },
      {
        id: "acm",
        label: "ACM (acmart, sigconf)",
        hint: "ACM conferences and workshops",
        brief:
          "Use \\documentclass[sigconf]{acmart} with CCS concepts, keywords and ACM reference format.",
      },
      {
        id: "springer_lncs",
        label: "Springer LNCS",
        hint: "Springer proceedings",
        brief:
          "Use \\documentclass{llncs} with \\institute, abstract and keywords, and splncs04-style references.",
      },
      {
        id: "elsevier",
        label: "Elsevier (elsarticle)",
        hint: "Journal submissions",
        brief:
          "Use \\documentclass[preprint,12pt]{elsarticle} with frontmatter, highlights and elsarticle-num references.",
      },
      {
        id: "apa_university",
        label: "University / APA report style",
        hint: "Single column, APA 7 citations",
        brief:
          "Use \\documentclass[12pt]{article} with 1-inch margins, double spacing and APA 7th edition in-text citations plus a References list.",
      },
    ],
  },
  {
    id: "literature_review",
    label: "Literature Review",
    description:
      "A structured survey of the work around your topic, grouped into themes with a comparison table and research gaps.",
    formats: [
      {
        id: "thematic",
        label: "Thematic review",
        hint: "Grouped by theme, with gaps",
        brief:
          "Use \\documentclass[12pt]{article}. Organise the body into thematic subsections, include a comparison table of the reviewed works and an explicit research-gap section.",
      },
      {
        id: "systematic_prisma",
        label: "Systematic (PRISMA)",
        hint: "Search protocol + inclusion criteria",
        brief:
          "Follow PRISMA: research questions, search strategy, inclusion/exclusion criteria, study selection counts, synthesis and limitations.",
      },
      {
        id: "ieee_survey",
        label: "IEEE survey paper",
        hint: "Two-column survey",
        brief:
          "Use \\documentclass[journal]{IEEEtran} for a survey with taxonomy figure description, comparison tables and open challenges.",
      },
    ],
  },
  {
    id: "project_report",
    label: "Project Report",
    description:
      "The classic college submission: introduction, system design, implementation, testing, results and conclusion.",
    formats: [
      {
        id: "university_report",
        label: "University thesis style",
        hint: "Chapters, front matter, appendix",
        brief:
          "Use \\documentclass[12pt,a4paper]{report} with title page, certificate/declaration placeholders, acknowledgements, table of contents and numbered chapters.",
      },
      {
        id: "concise_report",
        label: "Concise report",
        hint: "Short 8-12 page format",
        brief:
          "Use \\documentclass[11pt]{article}, a compact structure with numbered sections and no chapter-level front matter.",
      },
    ],
  },
  {
    id: "synopsis",
    label: "Synopsis / Proposal",
    description:
      "A short proposal for approval: problem, objectives, methodology, expected outcome and timeline.",
    formats: [
      {
        id: "standard_synopsis",
        label: "Standard synopsis",
        hint: "4-6 pages",
        brief:
          "Use \\documentclass[12pt]{article}. Sections: Title, Introduction, Literature Survey, Problem Statement, Objectives, Proposed Methodology, Expected Outcome, Timeline (table), References.",
      },
      {
        id: "grant_style",
        label: "Grant / funding proposal",
        hint: "Impact + budget focus",
        brief:
          "Structure for a funding body: significance, innovation, approach, deliverables, milestones table, budget justification and team roles.",
      },
    ],
  },
];

export const findDocType = (id: string) => DOC_TYPES.find((t) => t.id === id) ?? null;

/** Paper sizes a student can pick for the finished document. */
export const PAPER_SIZES = [
  {
    id: "a4",
    label: "A4",
    width: "210mm",
    height: "297mm",
    pdf: "A4",
    twips: [11906, 16838],
    latex: "a4paper",
  },
  {
    id: "letter",
    label: "US Letter",
    width: "8.5in",
    height: "11in",
    pdf: "LETTER",
    twips: [12240, 15840],
    latex: "letterpaper",
  },
  {
    id: "legal",
    label: "US Legal",
    width: "8.5in",
    height: "14in",
    pdf: "LEGAL",
    twips: [12240, 20160],
    latex: "legalpaper",
  },
] as const;

export type PaperSizeId = (typeof PAPER_SIZES)[number]["id"] | "custom";

/** Limits for a custom paper size, in millimetres. */
export const CUSTOM_MIN_MM = 50;
export const CUSTOM_MAX_MM = 1200;

/** A paper size ready for the preview, PDF, Word and LaTeX. */
export interface PaperSpec {
  label: string;
  width: string;
  height: string;
  /** pdfmake page size: a named size or points. */
  pdf: string | { width: number; height: number };
  twips: readonly [number, number];
  latex: string;
}

/** A preset by id, or a custom size from width and height in millimetres. */
export function resolvePaper(
  id: string | undefined,
  widthMm?: number,
  heightMm?: number,
): PaperSpec {
  if (id === "custom" && widthMm && heightMm) {
    const w = Math.round(widthMm * 10) / 10;
    const h = Math.round(heightMm * 10) / 10;
    return {
      label: `Custom ${w} × ${h} mm`,
      width: `${w}mm`,
      height: `${h}mm`,
      pdf: { width: Math.round(w * 2.83465), height: Math.round(h * 2.83465) },
      twips: [Math.round(w * 56.6929), Math.round(h * 56.6929)],
      latex: `paperwidth=${w}mm,paperheight=${h}mm`,
    };
  }
  return PAPER_SIZES.find((p) => p.id === id) ?? PAPER_SIZES[0];
}

/** The paper a saved document was written for. */
export const paperFromMeta = (meta: Record<string, string> | null | undefined) =>
  resolvePaper(
    meta?.["paper_size"],
    Number(meta?.["paper_width_mm"]),
    Number(meta?.["paper_height_mm"]),
  );
export type PaperOrientation = "portrait" | "landscape";

export const MIN_PAGES = 1;
/** Upper bound so one writing run can still deliver the whole document. */
export const MAX_PAGES = 100;
export const DEFAULT_PAGES = 2;

export const paperSize = (id: string | undefined) =>
  PAPER_SIZES.find((p) => p.id === id) ?? PAPER_SIZES[0];

export const paperOrientation = (value: string | undefined): PaperOrientation =>
  value === "landscape" ? "landscape" : "portrait";

/** Rough words per page for the writer model: about 450 portrait, 600 landscape. */
export const wordsPerPage = (orientation: PaperOrientation) =>
  orientation === "landscape" ? 600 : 450;
