import type { DocSection } from "@/lib/documents.functions";

/**
 * Formatted text from the document editor, read into plain data so the paper
 * preview, Word and PDF exports can draw it without ever injecting HTML.
 */

export interface RichRun {
  text: string;
  bold?: boolean | undefined;
  italic?: boolean | undefined;
  underline?: boolean | undefined;
  strike?: boolean | undefined;
  /** CSS colour, e.g. "#1a73e8". */
  color?: string | undefined;
  highlight?: string | undefined;
  /** Font size in points. */
  sizePt?: number | undefined;
  font?: string | undefined;
}

export type RichAlign = "left" | "center" | "right" | "justify";

export interface RichBlock {
  tag: "p" | "h3" | "h4" | "li" | "quote";
  ordered?: boolean | undefined;
  /** 1-based position in a numbered list. */
  index?: number | undefined;
  depth?: number | undefined;
  align?: RichAlign | undefined;
  runs: RichRun[];
}

const canParse = () => typeof DOMParser !== "undefined";

function cssPt(value: string) {
  const n = parseFloat(value);
  if (!Number.isFinite(n)) return undefined;
  if (value.endsWith("px")) return Math.round(n * 0.75 * 2) / 2;
  if (value.endsWith("em") || value.endsWith("rem")) return n * 12;
  return n; // pt
}

function inlineRuns(node: Node, style: Omit<RichRun, "text">, out: RichRun[]) {
  if (node.nodeType === 3) {
    const text = node.textContent ?? "";
    if (text) out.push({ ...style, text });
    return;
  }
  if (!(node instanceof HTMLElement)) return;
  const tag = node.tagName.toLowerCase();
  if (tag === "br") {
    out.push({ ...style, text: "\n" });
    return;
  }
  const next = { ...style };
  if (tag === "strong" || tag === "b") next.bold = true;
  if (tag === "em" || tag === "i") next.italic = true;
  if (tag === "u") next.underline = true;
  if (tag === "s" || tag === "strike" || tag === "del") next.strike = true;
  if (tag === "mark")
    next.highlight = node.getAttribute("data-color") || node.style.backgroundColor || "#fff59d";
  if (node.style.color) next.color = node.style.color;
  if (node.style.backgroundColor && tag !== "mark") next.highlight = node.style.backgroundColor;
  if (node.style.fontSize) next.sizePt = cssPt(node.style.fontSize);
  if (node.style.fontFamily)
    next.font = node.style.fontFamily.replace(/["']/g, "").split(",")[0]!.trim();
  if (node.style.fontWeight === "bold" || Number(node.style.fontWeight) >= 600) next.bold = true;
  if (node.style.fontStyle === "italic") next.italic = true;
  node.childNodes.forEach((child) => inlineRuns(child, next, out));
}

function alignOf(el: HTMLElement): RichAlign | undefined {
  const a = el.style.textAlign;
  return a === "left" || a === "center" || a === "right" || a === "justify" ? a : undefined;
}

function blockFrom(
  el: HTMLElement,
  tag: RichBlock["tag"],
  extra: Partial<RichBlock> = {},
): RichBlock {
  const runs: RichRun[] = [];
  el.childNodes.forEach((child) => inlineRuns(child, {}, runs));
  return { tag, align: alignOf(el), runs, ...extra };
}

function collect(el: Element, out: RichBlock[], depth = 0) {
  for (const child of Array.from(el.children) as HTMLElement[]) {
    const tag = child.tagName.toLowerCase();
    if (tag === "p" || tag === "div") out.push(blockFrom(child, "p"));
    else if (tag === "h1" || tag === "h2" || tag === "h3") out.push(blockFrom(child, "h3"));
    else if (/^h[4-6]$/.test(tag)) out.push(blockFrom(child, "h4"));
    else if (tag === "blockquote") {
      for (const inner of Array.from(child.children) as HTMLElement[])
        out.push(blockFrom(inner, "quote"));
    } else if (tag === "ul" || tag === "ol") {
      let index = 0;
      for (const li of Array.from(child.children) as HTMLElement[]) {
        index += 1;
        const own = li.querySelector(":scope > p") as HTMLElement | null;
        out.push(blockFrom(own ?? li, "li", { ordered: tag === "ol", index, depth }));
        for (const nested of Array.from(li.querySelectorAll(":scope > ul, :scope > ol"))) {
          const wrap = document.createElement("div");
          wrap.appendChild(nested.cloneNode(true));
          collect(wrap, out, depth + 1);
        }
      }
    }
  }
  return out;
}

/** Reads editor HTML into blocks; returns [] where no DOM parser exists (server). */
export function parseRichHtml(html: string): RichBlock[] {
  if (!canParse() || !html) return [];
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  return collect(doc.body, []).filter((b) => b.runs.some((r) => r.text.trim()) || b.tag === "p");
}

export const blockText = (b: RichBlock) => b.runs.map((r) => r.text).join("");

/** Plain text of a section, used by the AI tools, LaTeX and search. */
export function richPlainText(blocks: RichBlock[]) {
  return blocks
    .map((b) => {
      const text = blockText(b).trim();
      if (!text) return "";
      if (b.tag === "li")
        return `${"  ".repeat(b.depth ?? 0)}${b.ordered ? `${b.index}.` : "•"} ${text}`;
      return text;
    })
    .filter(Boolean)
    .join("\n\n");
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** One editor document: each section is a Heading 1 followed by its content. */
export function sectionsToEditorHtml(sections: DocSection[]) {
  return sections
    .map((s) => {
      const body =
        s.html ??
        s.body
          .split(/\n{2,}/)
          .map((p) => p.trim())
          .filter(Boolean)
          .map((p) =>
            /^([A-Z])[.)]\s+(.{2,80})$/.test(p)
              ? `<h3>${esc(p)}</h3>`
              : `<p>${esc(p).replace(/\n/g, "<br>")}</p>`,
          )
          .join("");
      return `<h2>${esc(s.heading)}</h2>${body || "<p></p>"}`;
    })
    .join("");
}

/** Splits the editor document back into sections at each Heading 1. */
export function editorHtmlToSections(html: string): DocSection[] {
  if (!canParse()) return [];
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  const sections: DocSection[] = [];
  let current: { heading: string; nodes: Element[] } | null = null;
  const lead: Element[] = [];
  for (const child of Array.from(doc.body.children)) {
    if (child.tagName.toLowerCase() === "h2") {
      if (current) sections.push(finish(current));
      current = { heading: (child.textContent ?? "").trim() || "Untitled section", nodes: [] };
    } else if (current) current.nodes.push(child);
    else lead.push(child);
  }
  if (current) sections.push(finish(current));
  if (lead.length) {
    if (sections[0]) {
      const extra = finish({ heading: "", nodes: lead });
      sections[0] = {
        ...sections[0],
        html: (extra.html ?? "") + (sections[0].html ?? ""),
        body: [extra.body, sections[0].body].filter(Boolean).join("\n\n"),
      };
    } else sections.push(finish({ heading: "Document", nodes: lead }));
  }
  return sections;
}

function finish({ heading, nodes }: { heading: string; nodes: Element[] }): DocSection {
  const html = nodes.map((n) => n.outerHTML).join("");
  const wrap = document.createElement("div");
  wrap.innerHTML = html;
  return { heading, body: richPlainText(collect(wrap, [])), html };
}
