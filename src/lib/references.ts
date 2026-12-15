/** Checked references and their formatting; shared by the server and the browser. */

export interface DocReference {
  /** 1-based number used for in-text citations such as [3]. */
  n: number;
  doi: string;
  title: string;
  /** "Given Family" names, in order. */
  authors: string[];
  year: number | null;
  venue: string;
  volume: string;
  issue: string;
  pages: string;
  publisher: string;
  /** Crossref work type, e.g. "journal-article", "proceedings-article". */
  type: string;
}

/* ------------------------------------------------------------------ */
/* Formatting                                                          */
/* ------------------------------------------------------------------ */

function initials(name: string) {
  const parts = name.split(/\s+/).filter(Boolean);
  const family = parts.pop() ?? "";
  return [...parts.map((p) => `${p[0]!.toUpperCase()}.`), family].join(" ");
}

function apaName(name: string) {
  const parts = name.split(/\s+/).filter(Boolean);
  const family = parts.pop() ?? "";
  return parts.length
    ? `${family}, ${parts.map((p) => `${p[0]!.toUpperCase()}.`).join(" ")}`
    : family;
}

/** One reference as plain text, in IEEE style or APA 7 style. */
export function formatReference(ref: DocReference, style: "ieee" | "apa" = "ieee") {
  const doi = `https://doi.org/${ref.doi}`;
  if (style === "apa") {
    const names = ref.authors.map(apaName);
    const who =
      names.length > 20
        ? `${names.slice(0, 19).join(", ")}, ... ${names.at(-1)}`
        : names.length > 1
          ? `${names.slice(0, -1).join(", ")}, & ${names.at(-1)}`
          : names[0];
    const where = [
      ref.venue,
      ref.volume ? `${ref.volume}${ref.issue ? `(${ref.issue})` : ""}` : "",
      ref.pages,
    ]
      .filter(Boolean)
      .join(", ");
    return `${who} (${ref.year ?? "n.d."}). ${ref.title}. ${where ? `${where}. ` : ""}${doi}`;
  }
  const names = ref.authors.map(initials);
  const who =
    names.length > 6
      ? `${names[0]} et al.`
      : names.length === 2
        ? `${names[0]} and ${names[1]}`
        : names.length > 1
          ? `${names.slice(0, -1).join(", ")}, and ${names.at(-1)}`
          : names[0];
  const bits = [
    ref.venue,
    ref.volume ? `vol. ${ref.volume}` : "",
    ref.issue ? `no. ${ref.issue}` : "",
    ref.pages ? `pp. ${ref.pages}` : "",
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
  const bib = latexBibliography(refs, style);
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
