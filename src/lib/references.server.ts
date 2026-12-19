/**
 * Real, checked references for generated documents.
 *
 * The writer model never invents sources. Before it writes, we search OpenAlex
 * (an open index of published research) for works related to the project,
 * then cross-check every candidate against Crossref, the registry that issues
 * DOIs. Only works whose DOI resolves in Crossref to the same title are kept,
 * and the citation is built from Crossref's record, not from model output.
 */

import type { DocReference } from "@/lib/references";

const TIMEOUT_MS = 9000;
const UA = "GetProjectHelper/1.0 (https://getprojecthelper.com)";

async function getJson(url: string): Promise<unknown | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers: { Accept: "application/json", "User-Agent": UA },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const normTitle = (t: string) =>
  t
    .toLowerCase()
    .replace(/<[^>]+>/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Share of words two titles have in common (0..1). */
export function titleSimilarity(a: string, b: string) {
  const wa = new Set(normTitle(a).split(" ").filter(Boolean));
  const wb = new Set(normTitle(b).split(" ").filter(Boolean));
  if (!wa.size || !wb.size) return 0;
  let common = 0;
  for (const w of wa) if (wb.has(w)) common += 1;
  return common / Math.max(wa.size, wb.size);
}

const cleanDoi = (doi: string) =>
  doi
    .trim()
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, "")
    .toLowerCase();

const STOP = new Set(
  "a an and the of for in on to with using based via by from into towards toward system project app application dashboard tool platform web".split(
    " ",
  ),
);

/** Search phrases built from the project title and keywords, most specific first. */
export function searchQueries(title: string, keywords: string) {
  const queries: string[] = [];
  const core = title
    .split(/\s+/)
    .filter((w) => !STOP.has(w.toLowerCase().replace(/[^a-z]/g, "")))
    .join(" ")
    .trim();
  if (core) queries.push(core);
  for (const k of keywords.split(/[,;]/)) {
    const kw = k.trim();
    if (kw.length > 2 && queries.length < 6) queries.push(kw);
  }
  if (title.trim() && !queries.includes(title.trim())) queries.push(title.trim());
  return [...new Set(queries)].slice(0, 6);
}

interface Candidate {
  doi: string;
  title: string;
}

/** Related published works from OpenAlex that carry a DOI. */
async function openAlexCandidates(query: string, perPage: number): Promise<Candidate[]> {
  const params = new URLSearchParams({
    search: query,
    "per-page": String(perPage),
    filter: "has_doi:true,type:article|review|book-chapter|preprint",
    select: "doi,display_name,cited_by_count",
  });
  const body = (await getJson(`https://api.openalex.org/works?${params}`)) as {
    results?: { doi?: string | null; display_name?: string | null }[];
  } | null;
  return (body?.results ?? [])
    .filter((r) => r.doi && r.display_name)
    .map((r) => ({ doi: cleanDoi(r.doi!), title: r.display_name! }));
}

/** Related works from Crossref's own search, used when OpenAlex returns nothing. */
async function crossrefCandidates(query: string, rows: number): Promise<Candidate[]> {
  const body = (await getJson(
    `https://api.crossref.org/works?query.bibliographic=${encodeURIComponent(query)}&rows=${rows}&filter=type:journal-article,type:proceedings-article`,
  )) as { message?: { items?: { DOI?: string; title?: string[] }[] } } | null;
  return (body?.message?.items ?? [])
    .filter((i) => i.DOI && i.title?.[0])
    .map((i) => ({ doi: cleanDoi(i.DOI!), title: i.title![0]!.replace(/<[^>]+>/g, "").trim() }));
}

interface CrossrefWork {
  DOI?: string;
  title?: string[];
  author?: { given?: string; family?: string; name?: string }[];
  issued?: { "date-parts"?: (number | null)[][] };
  "container-title"?: string[];
  volume?: string;
  issue?: string;
  page?: string;
  publisher?: string;
  type?: string;
}

/** Looks the DOI up in Crossref and keeps it only if the titles agree. */
export async function verifyWithCrossref(candidate: Candidate): Promise<DocReference | null> {
  const body = (await getJson(
    `https://api.crossref.org/works/${encodeURIComponent(candidate.doi)}`,
  )) as { message?: CrossrefWork } | null;
  const work = body?.message;
  const title = work?.title?.[0]?.replace(/<[^>]+>/g, "").trim();
  if (!work || !title) return null;
  if (titleSimilarity(title, candidate.title) < 0.8) return null;
  const authors = (work.author ?? [])
    .map((a) => (a.family ? [a.given, a.family].filter(Boolean).join(" ") : (a.name ?? "")))
    .filter(Boolean);
  if (!authors.length) return null;
  const year = work.issued?.["date-parts"]?.[0]?.[0] ?? null;
  return {
    n: 0,
    doi: cleanDoi(work.DOI ?? candidate.doi),
    title,
    authors,
    year,
    venue: work["container-title"]?.[0] ?? "",
    volume: work.volume ?? "",
    issue: work.issue ?? "",
    pages: work.page ?? "",
    publisher: work.publisher ?? "",
    type: work.type ?? "",
  };
}

/** Minimum references a document must carry, by type, scaled for very short documents. */
export function minimumReferences(docType: string, pageCount: number) {
  const base =
    docType === "literature_review"
      ? 15
      : docType === "research_paper"
        ? 10
        : docType === "project_report"
          ? 8
          : 5;
  return Math.max(3, Math.min(base, pageCount * 3));
}

/**
 * Finds and checks real references for a project. Returns up to `want` works,
 * each confirmed in Crossref.
 */
export async function findVerifiedReferences(opts: {
  title: string;
  keywords: string;
  want: number;
}): Promise<DocReference[]> {
  const queries = searchQueries(opts.title, opts.keywords);
  const perQuery = Math.min(25, Math.ceil((opts.want * 2) / Math.max(1, queries.length)) + 4);
  let lists = await Promise.all(queries.map((q) => openAlexCandidates(q, perQuery)));
  // OpenAlex can be unreachable from the server; Crossref search is the backup.
  if (!lists.some((l) => l.length)) {
    lists = await Promise.all(queries.map((q) => crossrefCandidates(q, perQuery)));
  }

  // Interleave results so every query contributes its best matches.
  const seen = new Set<string>();
  const candidates: Candidate[] = [];
  for (let i = 0; i < perQuery; i += 1) {
    for (const list of lists) {
      const c = list[i];
      if (c && !seen.has(c.doi)) {
        seen.add(c.doi);
        candidates.push(c);
      }
    }
  }

  const verified: DocReference[] = [];
  const pool = candidates.slice(0, Math.min(60, opts.want * 2 + 6));
  for (let i = 0; i < pool.length && verified.length < opts.want; i += 6) {
    const batch = await Promise.all(pool.slice(i, i + 6).map(verifyWithCrossref));
    for (const ref of batch) if (ref && verified.length < opts.want) verified.push(ref);
  }
  return verified.map((r, i) => ({ ...r, n: i + 1 }));
}

/* ------------------------------------------------------------------ */
/* Citations in the written text                                       */
/* ------------------------------------------------------------------ */

const CITE = /\[(\d+(?:\s*[-–,]\s*\d+)*)\]/g;

function expand(group: string) {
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

/**
 * Renumbers citations in order of first use (IEEE style), drops any number
 * that is not in the checked list, and returns the references actually cited.
 * Uncited checked references are appended until `minimum` is reached.
 */
export function settleCitations(
  texts: string[],
  refs: DocReference[],
  minimum: number,
): { texts: string[]; references: DocReference[]; map: Map<number, number> } {
  const byN = new Map(refs.map((r) => [r.n, r]));
  const map = new Map<number, number>();
  for (const text of texts) {
    for (const m of text.matchAll(CITE)) {
      for (const n of expand(m[1]!)) if (byN.has(n) && !map.has(n)) map.set(n, map.size + 1);
    }
  }
  for (const r of refs) {
    if (map.size >= minimum) break;
    if (!map.has(r.n)) map.set(r.n, map.size + 1);
  }
  const rewritten = texts.map((text) =>
    text
      .replace(CITE, (_all, group: string) => {
        const nums = [
          ...new Set(
            expand(group)
              .map((n) => map.get(n))
              .filter(Boolean),
          ),
        ] as number[];
        return nums.length ? `[${nums.sort((a, b) => a - b).join(", ")}]` : "";
      })
      .replace(/\s+([.,;:])/g, "$1")
      .replace(/ {2,}/g, " "),
  );
  const references = [...map.entries()]
    .sort((a, b) => a[1] - b[1])
    .map(([old, n]) => ({ ...byN.get(old)!, n }));
  return { texts: rewritten, references, map };
}
