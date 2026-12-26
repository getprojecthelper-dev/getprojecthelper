/** Checked references and their formatting; shared by the server and the browser. */

export interface DocReference {
  /** 1-based number used for in-text citations such as [3]. */
  n: number;
  doi: string;
  title: string;
  /** "Given Family" names, in order. */
  authors: string[];
  /** Family name of each author, same order; without it, the last word is assumed. */
  families?: string[];
  year: number | null;
  venue: string;
  volume: string;
  issue: string;
  pages: string;
  /** Used by journals that number articles instead of pages. */
  articleNumber?: string;
  publisher: string;
  /** Crossref work type, e.g. "journal-article", "proceedings-article". */
  type: string;
}

/* ------------------------------------------------------------------ */
/* Formatting                                                          */
/* ------------------------------------------------------------------ */

/** Splits "Ludwig van Beethoven" into given and family parts, keeping "van Beethoven" whole. */
function splitName(name: string, family?: string) {
  const full = name.trim();
  if (family && full.endsWith(family)) {
    return { given: full.slice(0, -family.length).trim(), family };
  }
  const parts = full.split(/\s+/);
  const last = parts.pop() ?? "";
  return { given: parts.join(" "), family: last };
}

/** "Jean-Pierre A." → "J.-P. A." */
const givenInitials = (given: string) =>
  given
    .split(/\s+/)
    .filter(Boolean)
    .map((part) =>
      part
        .split("-")
        .filter(Boolean)
        .map((p) => `${[...p][0]!.toUpperCase()}.`)
        .join("-"),
    )
    .join(" ");

function initials(name: string, family?: string) {
  const n = splitName(name, family);
  return [givenInitials(n.given), n.family].filter(Boolean).join(" ");
}

function apaName(name: string, family?: string) {
  const n = splitName(name, family);
  return n.given ? `${n.family}, ${givenInitials(n.given)}` : n.family;
}

const pageRange = (pages: string) => pages.replace(/\s*[-–—]+\s*/g, "–");

/** One reference as plain text, in IEEE style or APA 7 style. */
export function formatReference(ref: DocReference, style: "ieee" | "apa" = "ieee") {
  const doi = `https://doi.org/${ref.doi}`;
  if (style === "apa") {
    const names = ref.authors.map((a, i) => apaName(a, ref.families?.[i]));
    const who =
      names.length > 20
        ? `${names.slice(0, 19).join(", ")}, ... ${names.at(-1)}`
        : names.length > 1
          ? `${names.slice(0, -1).join(", ")}, & ${names.at(-1)}`
          : names[0];
    const where = [
      ref.venue,
      ref.volume ? `${ref.volume}${ref.issue ? `(${ref.issue})` : ""}` : "",
      ref.pages ? pageRange(ref.pages) : ref.articleNumber ? `Article ${ref.articleNumber}` : "",
    ]
      .filter(Boolean)
      .join(", ");
    return `${who} (${ref.year ?? "n.d."}). ${ref.title}. ${where ? `${where}. ` : ""}${doi}`;
  }
  const names = ref.authors.map((a, i) => initials(a, ref.families?.[i]));
  const who =
    names.length > 6
      ? `${names[0]} et al.`
      : names.length === 2
        ? `${names[0]} and ${names[1]}`
        : names.length > 1
          ? `${names.slice(0, -1).join(", ")}, and ${names.at(-1)}`
          : names[0];
  // Some registries file an article number such as "e2549093" as a page.
  const article = ref.articleNumber || (/^[a-z]+\d+$/i.test(ref.pages) ? ref.pages : "");
  const pages = ref.pages && ref.pages !== article ? pageRange(ref.pages) : "";
  const inBook = ref.type === "proceedings-article" || ref.type === "book-chapter";
  const bits = [
    ref.venue && inBook ? `in ${ref.venue}` : ref.venue,
    ref.volume ? `vol. ${ref.volume}` : "",
    ref.issue ? `no. ${ref.issue}` : "",
    pages ? `${pages.includes("–") ? "pp." : "p."} ${pages}` : article ? `Art. no. ${article}` : "",
    ref.year ? String(ref.year) : "",
  ].filter(Boolean);
  return `[${ref.n}] ${who}, "${ref.title}," ${bits.length ? `${bits.join(", ")}, ` : ""}doi: ${ref.doi}.`;
}

const texEscape = (s: string) =>
  s.replace(/([&%$#_{}])/g, "\\$1").replace(/~/g, "\\textasciitilde{}");

/** A thebibliography block whose keys are ref1, ref2, ... */
export function latexBibliography(refs: DocReference[], style: "ieee" | "apa") {
  const items = refs
    .map(
      (r) =>
        `\\bibitem{ref${r.n}} ${texEscape(formatReference(r, style).replace(/^\[\d+\]\s*/, ""))}`,
    )
    .join("\n");
  return `\\begin{thebibliography}{${refs.length}}\n${items}\n\\end{thebibliography}`;
}

/** Remaps \cite{refN} keys and swaps in the checked bibliography. */
export function settleLatex(
  latex: string,
  map: Map<number, number>,
  refs: DocReference[],
  style: "ieee" | "apa",
) {
  let out = latex.replace(/\\cite[tp]?\{([^}]*)\}/g, (_all, keys: string) => {
    const nums = keys
      .split(",")
      .map((k) => map.get(parseInt(k.trim().replace(/^ref/, ""), 10)))
      .filter(Boolean) as number[];
    return nums.length ? `\\cite{${nums.map((n) => `ref${n}`).join(",")}}` : "";
  });
  // LaTeX rejects a bibliography with no entries.
  const bib = refs.length ? latexBibliography(refs, style) : "";
  if (/\\begin\{thebibliography\}[\s\S]*?\\end\{thebibliography\}/.test(out)) {
    out = out.replace(/\\begin\{thebibliography\}[\s\S]*?\\end\{thebibliography\}/, () => bib);
  } else {
    out = out.replace(/\\bibliography\{[^}]*\}|\\printbibliography/, "");
    out = out.includes("\\end{document}")
      ? out.replace("\\end{document}", () => `${bib}\n\\end{document}`)
      : `${out}\n${bib}`;
  }
  return out;
}

export const referenceStyle = (format: string): "ieee" | "apa" =>
  format === "apa_university" ? "apa" : "ieee";

/** Reads checked references stored on a document's meta. */
export function storedReferences(meta: Record<string, string> | null | undefined): DocReference[] {
  try {
    const parsed = JSON.parse(meta?.["references"] ?? "[]") as DocReference[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
