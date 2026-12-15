import type { DocSection } from "@/lib/documents.functions";
import { parseRichHtml, type RichBlock } from "@/lib/rich-text";

/**
 * One shared reading of a generated document's sections, so the on-screen
 * paper and the Word download lay out the same structure.
 */

const ROMAN: [number, string][] = [
  [10, "X"],
  [9, "IX"],
  [5, "V"],
  [4, "IV"],
  [1, "I"],
];

export function roman(n: number) {
  let out = "";
  let rest = n;
  for (const [value, sign] of ROMAN) {
    while (rest >= value) {
      out += sign;
      rest -= value;
    }
  }
  return out;
}

/** Strips any numbering the writer already put in the heading ("3.", "III.", "A."). */
export const cleanHeading = (h: string) =>
  h.replace(/^\s*(?:[0-9]+|[IVXLC]+|[A-Z])[.)]\s*/i, "").trim();

const isFrontMatter = (h: string) => /abstract|index terms|keywords?/i.test(h);

/** Templates typeset in two columns; the rest are single-column. */
const TWO_COLUMN_FORMATS = new Set(["ieee", "acm", "ieee_survey"]);
export const isTwoColumn = (format: string | undefined) => TWO_COLUMN_FORMATS.has(format ?? "");

/** Longest paragraph piece before it is split at a sentence, so pages can break inside it. */
const MAX_PIECE = 520;

function splitLong(text: string): string[] {
  if (text.length <= MAX_PIECE) return [text];
  const sentences = text.match(/[^.!?]+[.!?]+["')\]]*\s*|[^.!?]+$/g) ?? [text];
  const pieces: string[] = [];
  let current = "";
  for (const sentence of sentences) {
    if (current && (current + sentence).length > MAX_PIECE) {
      pieces.push(current.trim());
      current = "";
    }
    current += sentence;
  }
  if (current.trim()) pieces.push(current.trim());
  return pieces;
}

export type PaperBlock =
  | { kind: "abstract"; label: string; text: string }
  | { kind: "heading"; text: string }
  | { kind: "subheading"; text: string }
  | { kind: "reference"; text: string }
  /** Formatted content written in the document editor. */
  | { kind: "rich"; block: RichBlock }
  /** `continued` marks the second and later pieces of one paragraph (no first-line indent). */
  | { kind: "paragraph"; text: string; continued: boolean };

export interface PaperLayout {
  blocks: PaperBlock[];
}

export function paperLayout(
  sections: DocSection[],
  keywords?: string,
  references: string[] = [],
): PaperLayout {
  const front = sections.filter((s) => isFrontMatter(s.heading));
  const body = sections.filter((s) => !isFrontMatter(s.heading));
  const abstract = front.find((s) => /abstract/i.test(s.heading))?.body.trim();
  const terms =
    front.find((s) => /index terms|keywords?/i.test(s.heading))?.body?.trim() || keywords || "";

  const blocks: PaperBlock[] = [];
  if (abstract) blocks.push({ kind: "abstract", label: "Abstract", text: abstract });
  if (terms) blocks.push({ kind: "abstract", label: "Index Terms", text: terms });

  body.forEach((section, i) => {
    blocks.push({ kind: "heading", text: `${roman(i + 1)}. ${cleanHeading(section.heading)}` });
    const rich = section.html ? parseRichHtml(section.html) : [];
    if (rich.length) {
      for (const block of rich) blocks.push({ kind: "rich", block });
      return;
    }
    for (const para of section.body
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean)) {
      const sub = /^([A-Z])[.)]\s+(.{2,80})$/.exec(para);
      if (sub) {
        blocks.push({ kind: "subheading", text: `${sub[1]}. ${sub[2]}` });
        continue;
      }
      splitLong(para.replace(/\s*\n\s*/g, " ")).forEach((text, j) =>
        blocks.push({ kind: "paragraph", text, continued: j > 0 }),
      );
    }
  });
  if (references.length) {
    blocks.push({ kind: "heading", text: "References" });
    for (const text of references) blocks.push({ kind: "reference", text });
  }
  return { blocks };
}
