/**
 * Real datasets for a project, from public catalogue search APIs rather than
 * model memory. Every result's landing page is fetched before it is shown, so
 * only datasets that still exist online reach the student.
 */

export interface FoundDataset {
  name: string;
  source: string;
  url: string;
  size: string;
  format: string;
  description: string;
}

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
    if (!res.ok) {
      console.error("Dataset catalogue request failed", res.status, new URL(url).host);
      return null;
    }
    return await res.json();
  } catch (error) {
    console.error("Dataset catalogue request failed", new URL(url).host, error);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const STOP = new Set(
  "a an and the of for in on to with using based via by from into system project app application dashboard tool platform web build planner analysis analyzer predictor prediction detection".split(
    " ",
  ),
);

/** Search phrases from the project title, broadest last. */
export function datasetQueries(title: string, description: string) {
  const words = title
    .split(/\s+/)
    .map((w) => w.replace(/[^a-zA-Z0-9-]/g, ""))
    .filter((w) => w.length > 2 && !STOP.has(w.toLowerCase()));
  const queries = [words.join(" "), words.slice(0, 2).join(" ")];
  const extra = description
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .split(" ")
    .filter((w) => w.length > 4 && !STOP.has(w))
    .slice(0, 3)
    .join(" ");
  if (extra) queries.push(extra);
  return [...new Set(queries.map((q) => q.trim()).filter((q) => q.length > 2))];
}

const humanBytes = (n: number | null | undefined) => {
  if (!n || !Number.isFinite(n)) return "";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let v = n;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i += 1;
  }
  return `${v.toFixed(v < 10 && i > 0 ? 1 : 0)} ${units[i]}`;
};

const clip = (s: string | null | undefined, n = 300) =>
  (s ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, n);

async function huggingFace(q: string): Promise<FoundDataset[]> {
  const body = (await getJson(
    `https://huggingface.co/api/datasets?search=${encodeURIComponent(q)}&limit=20&sort=downloads&direction=-1&full=true`,
  )) as
    | { id?: string; description?: string; cardData?: { pretty_name?: string }; tags?: string[] }[]
    | null;
  return (Array.isArray(body) ? body : [])
    .filter((d) => d.id)
    .map((d) => {
      const tags = d.tags ?? [];
      return {
        name: d.cardData?.pretty_name || d.id!,
        source: "Hugging Face",
        url: `https://huggingface.co/datasets/${d.id}`,
        size: tags.find((t) => t.startsWith("size_categories:"))?.split(":")[1] ?? "",
        format: tags.find((t) => t.startsWith("format:"))?.split(":")[1] ?? "",
        description: clip(d.description),
      };
    });
}

async function zenodo(q: string): Promise<FoundDataset[]> {
  const body = (await getJson(
    `https://zenodo.org/api/records?q=${encodeURIComponent(q)}&type=dataset&size=20&sort=bestmatch`,
  )) as {
    hits?: {
      hits?: {
        links?: { self_html?: string; html?: string };
        metadata?: { title?: string; description?: string };
        files?: { key?: string; size?: number }[];
      }[];
    };
  } | null;
  return (body?.hits?.hits ?? [])
    .filter((h) => h.metadata?.title && (h.links?.self_html || h.links?.html))
    .map((h) => {
      const files = h.files ?? [];
      const total = files.reduce((sum, f) => sum + (f.size ?? 0), 0);
      const ext = files[0]?.key?.split(".").pop()?.toUpperCase() ?? "";
      return {
        name: h.metadata!.title!,
        source: "Zenodo",
        url: (h.links!.self_html || h.links!.html)!,
        size: humanBytes(total),
        format: ext.length <= 6 ? ext : "",
        description: clip(h.metadata?.description),
      };
    });
}

async function dataGov(q: string): Promise<FoundDataset[]> {
  const body = (await getJson(
    `https://catalog.data.gov/api/3/action/package_search?q=${encodeURIComponent(q)}&rows=20`,
  )) as {
    result?: {
      results?: {
        name?: string;
        title?: string;
        notes?: string;
        resources?: { format?: string }[];
      }[];
    };
  } | null;
  return (body?.result?.results ?? [])
    .filter((r) => r.name && r.title)
    .map((r) => ({
      name: r.title!,
      source: "Data.gov",
      url: `https://catalog.data.gov/dataset/${r.name}`,
      size: "",
      format: [...new Set((r.resources ?? []).map((x) => x.format).filter(Boolean))]
        .slice(0, 3)
        .join(", "),
      description: clip(r.notes),
    }));
}

async function openMl(q: string): Promise<FoundDataset[]> {
  const body = (await getJson(
    `https://www.openml.org/api/v1/json/data/list/data_name/${encodeURIComponent(q.split(" ")[0] ?? q)}/limit/10/status/active`,
  )) as {
    data?: {
      dataset?: {
        did?: number;
        name?: string;
        format?: string;
        quality?: { name: string; value: string }[];
      }[];
    };
  } | null;
  return (body?.data?.dataset ?? [])
    .filter((d) => d.did && d.name)
    .map((d) => {
      const rows = d.quality?.find((x) => x.name === "NumberOfInstances")?.value;
      return {
        name: d.name!,
        source: "OpenML",
        url: `https://www.openml.org/d/${d.did}`,
        size: rows ? `${Math.round(Number(rows)).toLocaleString("en-US")} rows` : "",
        format: d.format ?? "ARFF",
        description: "",
      };
    });
}

/** True when the dataset's landing page answers with a success status. */
export async function linkIsLive(url: string) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: "GET",
      redirect: "follow",
      headers: { "User-Agent": UA, Accept: "text/html,application/json" },
      signal: controller.signal,
    });
    void res.body?.cancel();
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * One page of checked datasets. Candidates come from all catalogues in turn,
 * skipping any URL already shown; each is fetched to confirm it still exists.
 */
export async function findDatasetPage(opts: {
  title: string;
  description: string;
  exclude: string[];
  /** Names already shown, so a re-published copy of one is not repeated. */
  excludeNames?: string[];
  count: number;
}): Promise<FoundDataset[]> {
  const queries = datasetQueries(opts.title, opts.description);
  const lists = await Promise.all(
    queries.flatMap((q) => [huggingFace(q), zenodo(q), dataGov(q), openMl(q)]),
  );

  // Interleave so each catalogue and query contributes its best matches.
  const seen = new Set([
    ...opts.exclude.map((u) => u.toLowerCase()),
    ...(opts.excludeNames ?? []).map(
      (n) =>
        `name:${n
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, " ")
          .trim()}`,
    ),
  ]);
  const candidates: FoundDataset[] = [];
  const longest = Math.max(0, ...lists.map((l) => l.length));
  for (let i = 0; i < longest; i += 1) {
    for (const list of lists) {
      const d = list[i];
      const nameKey = d
        ? `name:${d.name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, " ")
            .trim()}`
        : "";
      if (d && !seen.has(d.url.toLowerCase()) && !seen.has(nameKey)) {
        seen.add(d.url.toLowerCase());
        seen.add(nameKey);
        candidates.push(d);
      }
    }
  }

  // Keep datasets about the project: the name must mention a key title word,
  // or the description must mention two. Strongest matches are checked first.
  const keys = [
    ...new Set(
      queries[0]!
        .toLowerCase()
        .split(" ")
        .filter((w) => w.length > 2),
    ),
  ].map((w) => w.replace(/(ing|s)$/, ""));
  const score = (d: FoundDataset) => {
    const name = d.name.toLowerCase();
    const text = d.description.toLowerCase();
    const inName = keys.filter((k) => name.includes(k)).length;
    const inText = keys.filter((k) => text.includes(k)).length;
    return inName >= 1 || inText >= 2 ? inName * 2 + inText : 0;
  };
  const ranked = candidates
    .map((d, i) => ({ d, i, s: score(d) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.d);

  const out: FoundDataset[] = [];
  for (let i = 0; i < ranked.length && out.length < opts.count; i += 6) {
    const batch = ranked.slice(i, i + 6);
    const live = await Promise.all(batch.map((d) => linkIsLive(d.url)));
    batch.forEach((d, j) => {
      if (live[j] && out.length < opts.count) out.push(d);
    });
  }
  return out;
}
