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
import { CITE, expandCitation, type LookupState } from "@/lib/reference-audit";

const TIMEOUT_MS = 9000;
const UA = "GetProjectHelper/1.0 (https://getprojecthelper.com)";

interface Lookup {
  state: LookupState;
  body: unknown;
}

/** Fetches JSON, keeping "no such record" apart from "the service didn't answer". */
async function lookupJson(url: string, retries = 3): Promise<Lookup> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers: { Accept: "application/json", "User-Agent": UA },
      signal: controller.signal,
    });
    if (res.status === 404) return { state: "missing", body: null };
    // Crossref turns away bursts; asked again a moment later, it answers.
    if (retries > 0 && (res.status === 429 || res.status >= 500)) {
      clearTimeout(timer);
      await new Promise((resolve) =>
        setTimeout(resolve, 700 * (4 - retries) + Math.random() * 400),
      );
      return await lookupJson(url, retries - 1);
    }
    if (!res.ok) return { state: "unreachable", body: null };
    return { state: "found", body: await res.json() };
  } catch {
    return { state: "unreachable", body: null };
  } finally {
    clearTimeout(timer);
  }
}

const getJson = async (url: string) => (await lookupJson(url)).body;

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

/** Registry text can carry markup and HTML entities; citations need neither. */
export const cleanText = (value: string) =>
  value
    .replace(/<\/?(?:i|b|em|strong|sub|sup|scp|jats:(?:italic|bold|sub|sup))>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(amp|lt|gt|quot|apos);/g, (_all, name: string) => ENTITIES[name]!)
    .replace(/&#(\d+);/g, (_all, code: string) => String.fromCodePoint(Number(code)))
    .replace(/\s+/g, " ")
    .trim();

/** A checked reference plus what it says, so the writer and the audit can compare claims. */
export interface SourceReference extends DocReference {
  abstract: string;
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

const topicWords = (text: string) => [
  ...new Set(
    normTitle(text)
      .split(" ")
      .filter((w) => w.length > 2 && !STOP.has(w))
      // Seven letters match "automation" with "automated" without a full stemmer.
      .map((w) => w.slice(0, 7)),
  ),
];

/** How much of the topic a work covers; 0 means it is not about the topic. */
export function topicScore(topic: string, title: string, abstract: string) {
  const words = topicWords(topic);
  if (!words.length) return 0;
  const inTitle = new Set(topicWords(title));
  const inText = new Set([...inTitle, ...topicWords(abstract)]);
  const hits = words.filter((w) => inText.has(w)).length;
  // One shared word ("workflow") is a coincidence, not a related paper.
  if (hits < Math.min(3, Math.max(Math.min(2, words.length), Math.ceil(words.length / 2))))
    return 0;
  return hits / words.length + words.filter((w) => inTitle.has(w)).length / words.length / 2;
}

/** Search phrases built from the project title and keywords, most specific first. */
export function searchQueries(title: string, keywords: string) {
  const words = title
    .replace(/[^\p{L}\p{N}\s-]+/gu, " ")
    .split(/\s+/)
    .filter((w) => w && !STOP.has(w.toLowerCase().replace(/[^a-z]/g, "")));
  const queries = [words.join(" "), words.slice(0, 3).join(" "), words.slice(0, 2).join(" ")];
  // A bare keyword such as "React" finds unrelated papers, so tie each one to the topic.
  for (const k of keywords.split(/[,;]/)) {
    const kw = k.trim();
    if (kw.length > 2) queries.push(`${words.slice(0, 2).join(" ")} ${kw}`.trim());
  }
  return [...new Set(queries.filter((q) => q.length > 2))].slice(0, 6);
}

interface Candidate {
  doi: string;
  title: string;
  abstract: string;
  /** Standing of the venue and paper, used to rank equally relevant work. */
  standing?: number;
}

/** OpenAlex stores abstracts as word positions; this puts the words back in order. */
function openAlexAbstract(index: Record<string, number[]> | null | undefined) {
  if (!index) return "";
  return cleanText(
    Object.entries(index)
      .flatMap(([word, at]) => at.map((position) => ({ position, word })))
      .sort((a, b) => a.position - b.position)
      .slice(0, 400)
      .map((w) => w.word)
      .join(" "),
  );
}

/** OpenAlex limits anonymous traffic per network; a key is optional and only raises the limit. */
function openAlexUrl(path: string, params: Record<string, string>) {
  const key = process.env["OPENALEX_API_KEY"];
  return `https://api.openalex.org/${path}?${new URLSearchParams({ ...params, ...(key ? { api_key: key } : {}) })}`;
}

/** Related published works from OpenAlex that carry a DOI. */
async function openAlexCandidates(query: string, perPage: number): Promise<Candidate[]> {
  const body = (await getJson(
    openAlexUrl("works", {
      search: query,
      "per-page": String(perPage),
      filter: "has_doi:true,is_retracted:false,type:article|review|book-chapter",
      select: "doi,display_name,abstract_inverted_index,cited_by_count,primary_location",
    }),
  )) as {
    results?: {
      doi?: string | null;
      display_name?: string | null;
      abstract_inverted_index?: Record<string, number[]> | null;
      cited_by_count?: number | null;
      primary_location?: {
        source?: { listed_in?: string[]; is_suspected_hijacked?: boolean } | null;
      } | null;
    }[];
  } | null;
  return (body?.results ?? [])
    .filter((r) => r.doi && r.display_name && !r.primary_location?.source?.is_suspected_hijacked)
    .map((r) => ({
      doi: cleanDoi(r.doi!),
      title: cleanText(r.display_name!),
      abstract: openAlexAbstract(r.abstract_inverted_index),
      // National and subject bodies keep lists of recognised journals; little-known ones are on none or one.
      standing:
        ((r.primary_location?.source?.listed_in?.length ?? 0) > 1 ? 1 : 0) +
        Math.min(0.4, Math.log10(1 + (r.cited_by_count ?? 0)) / 5),
    }));
}

/** Related works from Crossref's own search, used when OpenAlex returns nothing. */
async function crossrefCandidates(query: string, rows: number): Promise<Candidate[]> {
  const body = (await getJson(
    `https://api.crossref.org/works?query.bibliographic=${encodeURIComponent(query)}&rows=${rows}&filter=type:journal-article,type:proceedings-article`,
  )) as { message?: { items?: { DOI?: string; title?: string[]; abstract?: string }[] } } | null;
  return (body?.message?.items ?? [])
    .filter((i) => i.DOI && i.title?.[0])
    .map((i) => ({
      doi: cleanDoi(i.DOI!),
      title: cleanText(i.title![0]!),
      abstract: cleanText(i.abstract ?? ""),
    }));
}

interface CrossrefWork {
  DOI?: string;
  title?: string[];
  subtitle?: string[];
  abstract?: string;
  "article-number"?: string;
  "updated-by"?: { type?: string }[];
  author?: { given?: string; family?: string; name?: string }[];
  issued?: { "date-parts"?: (number | null)[][] };
  "container-title"?: string[];
  volume?: string;
  issue?: string;
  page?: string;
  publisher?: string;
  type?: string;
}

/** Published, reviewed work; preprints, datasets and posters are left out. */
const REVIEWED = new Set(["journal-article", "proceedings-article", "book-chapter"]);

function fromCrossref(work: CrossrefWork, doi: string): DocReference | null {
  const main = cleanText(work.title?.[0] ?? "");
  if (!main) return null;
  const sub = cleanText(work.subtitle?.[0] ?? "");
  const authors = (work.author ?? [])
    .map((a) =>
      a.family
        ? {
            name: cleanText([a.given, a.family].filter(Boolean).join(" ")),
            family: cleanText(a.family),
          }
        : { name: cleanText(a.name ?? ""), family: cleanText(a.name ?? "") },
    )
    .filter((a) => a.name);
  return {
    n: 0,
    doi: cleanDoi(work.DOI ?? doi),
    title: sub && !normTitle(main).includes(normTitle(sub)) ? `${main}: ${sub}` : main,
    authors: authors.map((a) => a.name),
    families: authors.map((a) => a.family),
    year: work.issued?.["date-parts"]?.[0]?.[0] ?? null,
    venue: cleanText(work["container-title"]?.[0] ?? ""),
    volume: work.volume ?? "",
    issue: work.issue ?? "",
    pages: work.page ?? "",
    articleNumber: work["article-number"] ?? "",
    publisher: work.publisher ?? "",
    type: work.type ?? "",
  };
}

const crossrefRetracted = (work: CrossrefWork) =>
  (work["updated-by"] ?? []).some((u) => /retract|withdraw/i.test(u.type ?? ""));

/** Titles agree with or without the subtitle, which indexes treat differently. */
const titlesAgree = (record: DocReference, work: CrossrefWork, title: string) =>
  Math.max(
    titleSimilarity(record.title, title),
    titleSimilarity(cleanText(work.title?.[0] ?? ""), title),
  ) >= 0.8;

const crossrefLookup = (doi: string) =>
  lookupJson(`https://api.crossref.org/works/${encodeURIComponent(doi)}`);

/** Looks the DOI up in Crossref and keeps it only if it is the same, reviewed, unretracted work. */
async function verifyWithCrossref(candidate: Candidate): Promise<SourceReference | null> {
  const { body } = await crossrefLookup(candidate.doi);
  const work = (body as { message?: CrossrefWork } | null)?.message;
  const record = work ? fromCrossref(work, candidate.doi) : null;
  if (!work || !record?.authors.length || !titlesAgree(record, work, candidate.title)) return null;
  if (!REVIEWED.has(record.type) || crossrefRetracted(work)) return null;
  return { ...record, abstract: candidate.abstract || cleanText(work.abstract ?? "") };
}

/** PubMed often has the abstract when the other indexes don't. */
async function pubmedAbstract(pmid: string) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(
      `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?db=pubmed&id=${pmid}&retmode=xml`,
      { headers: { "User-Agent": UA }, signal: controller.signal },
    );
    if (!res.ok) return { found: false, abstract: "" };
    const xml = await res.text();
    return {
      found: xml.includes("<PubmedArticle>"),
      abstract: cleanText(
        [...xml.matchAll(/<AbstractText[^>]*>([\s\S]*?)<\/AbstractText>/g)]
          .map((m) => m[1])
          .join(" "),
      ),
    };
  } catch {
    return { found: false, abstract: "" };
  } finally {
    clearTimeout(timer);
  }
}

/** Checks one printed reference against doi.org, Crossref, OpenAlex and PubMed. */
export async function checkReference(printed: DocReference) {
  const doi = cleanDoi(printed.doi);
  const [handle, crossref, openAlex] = await Promise.all([
    lookupJson(`https://doi.org/api/handles/${encodeURI(doi)}`),
    crossrefLookup(doi),
    lookupJson(
      openAlexUrl(`works/doi:${encodeURI(doi)}`, {
        select: "ids,is_retracted,abstract_inverted_index",
      }),
    ),
  ]);
  const work = (crossref.body as { message?: CrossrefWork } | null)?.message;
  const record = work ? fromCrossref(work, doi) : null;
  const indexed = openAlex.body as {
    ids?: { pmid?: string };
    is_retracted?: boolean;
    abstract_inverted_index?: Record<string, number[]> | null;
  } | null;
  const pmid = indexed?.ids?.pmid?.match(/\d+/)?.[0];
  const pubmed = pmid ? await pubmedAbstract(pmid) : { found: false, abstract: "" };
  return {
    resolver: handle.state,
    registry: crossref.state,
    record,
    titleMatches: Boolean(work && record && titlesAgree(record, work, printed.title)),
    retracted: Boolean(indexed?.is_retracted || (work && crossrefRetracted(work))),
    checkedWith: [
      handle.state === "found" ? "doi.org" : "",
      crossref.state === "found" ? "Crossref" : "",
      openAlex.state === "found" ? "OpenAlex" : "",
      pubmed.found ? "PubMed" : "",
    ].filter(Boolean),
    abstract:
      openAlexAbstract(indexed?.abstract_inverted_index) ||
      pubmed.abstract ||
      cleanText(work?.abstract ?? ""),
  };
}

/** How many references suit a document, by type and length. A target, never padded to. */
export function targetReferences(docType: string, pageCount: number) {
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
 * Finds and checks real references for a project. Returns up to `want` works on
 * the topic, best match first, each confirmed in Crossref. Fewer is fine: an
 * unrelated paper is worse than a short list.
 */
export async function findVerifiedReferences(opts: {
  title: string;
  keywords: string;
  want: number;
  /** Papers the student already picked; checked like the rest but kept regardless of topic. */
  preferred?: { doi: string; title: string }[];
  exclude?: string[];
}): Promise<SourceReference[]> {
  const queries = searchQueries(opts.title, opts.keywords);
  const perQuery = 25;
  let lists = await Promise.all(queries.map((q) => openAlexCandidates(q, perQuery)));
  // OpenAlex can be unreachable from the server; Crossref search is the backup.
  if (!lists.some((l) => l.length)) {
    lists = await Promise.all(queries.map((q) => crossrefCandidates(q, perQuery)));
  }

  const seen = new Set((opts.exclude ?? []).map(cleanDoi));
  const preferred = (opts.preferred ?? [])
    .map((p) => ({ doi: cleanDoi(p.doi), title: p.title, abstract: "" }))
    .filter((p) => !seen.has(p.doi) && seen.add(p.doi));
  const ranked = lists
    .flat()
    .filter((c) => !seen.has(c.doi) && seen.add(c.doi))
    .map((c) => ({ ...c, score: topicScore(opts.title, c.title, c.abstract) }))
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score + (b.standing ?? 0) - a.score - (a.standing ?? 0));
  const candidates: Candidate[] = [...preferred, ...ranked];

  const verified: SourceReference[] = [];
  const pool = candidates.slice(0, Math.min(60, opts.want * 2 + 6));
  for (let i = 0; i < pool.length && verified.length < opts.want; i += 4) {
    const batch = await Promise.all(pool.slice(i, i + 4).map(verifyWithCrossref));
    for (const ref of batch) if (ref && verified.length < opts.want) verified.push(ref);
  }
  return verified.map((r, i) => ({ ...r, n: i + 1 }));
}

/* ------------------------------------------------------------------ */
/* Citations in the written text                                       */
/* ------------------------------------------------------------------ */

/**
 * Renumbers citations in order of first use (IEEE style), drops any number
 * that is not in the checked list, and returns the references actually cited.
 * A reference the text never cites is left out rather than listed to look thorough.
 */
export function settleCitations(
  texts: string[],
  refs: DocReference[],
  /** Numbers already settled for the whole document, when rewriting only an excerpt. */
  fixed?: Map<number, number>,
): { texts: string[]; references: DocReference[]; map: Map<number, number> } {
  const byN = new Map(refs.map((r) => [r.n, r]));
  const map = fixed ?? new Map<number, number>();
  for (const text of fixed ? [] : texts) {
    for (const m of text.matchAll(CITE)) {
      for (const n of expandCitation(m[1]!))
        if (byN.has(n) && !map.has(n)) map.set(n, map.size + 1);
    }
  }
  const rewritten = texts.map((text) =>
    text
      .replace(CITE, (_all, group: string) => {
        const nums = [
          ...new Set(
            expandCitation(group)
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
