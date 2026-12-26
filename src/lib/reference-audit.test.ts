import { afterEach, describe, expect, it, vi } from "vitest";

import { citedSentences, judgeReference, needsReplacement } from "@/lib/reference-audit";
import {
  formatReference,
  latexBibliography,
  settleLatex,
  type DocReference,
} from "@/lib/references";
import {
  checkReference,
  findVerifiedReferences,
  searchQueries,
  settleCitations,
  topicScore,
} from "@/lib/references.server";

const ref = (n: number, over: Partial<DocReference> = {}): DocReference => ({
  n,
  doi: `10.1000/${n}`,
  title: `Paper number ${n}`,
  authors: ["Ada Lovelace"],
  families: ["Lovelace"],
  year: 2020,
  venue: "Journal of Tests",
  volume: "1",
  issue: "2",
  pages: "3-9",
  articleNumber: "",
  publisher: "",
  type: "journal-article",
  ...over,
});

const judge = (over: Partial<Parameters<typeof judgeReference>[0]> = {}) =>
  judgeReference({
    printed: ref(1),
    resolver: "found",
    registry: "found",
    record: ref(0, { title: over.printed?.title ?? "Paper number 1" }),
    titleMatches: true,
    retracted: false,
    ...over,
  });

afterEach(() => vi.unstubAllGlobals());

describe("judging a reference", () => {
  it("verifies only a resolving DOI with a matching record", () => {
    expect(judge()).toMatchObject({ status: "verified", issues: [] });
  });
  it("offers the registry's details when the printed ones differ", () => {
    const result = judge({ printed: ref(4, { year: 2019, volume: "" }) });
    expect(result.status).toBe("partial");
    expect(result.issues).toHaveLength(2);
    expect(result.corrected).toMatchObject({ n: 4, year: 2020, volume: "1" });
  });
  it("rejects a DOI that is missing or belongs to another work", () => {
    expect(judge({ resolver: "missing" })).toMatchObject({ status: "unverified", corrected: null });
    expect(judge({ titleMatches: false })).toMatchObject({ status: "unverified", corrected: null });
  });
  it("never treats a silent service as a pass or as proof of a fake", () => {
    const result = judge({ resolver: "unreachable", registry: "unreachable", record: null });
    expect(result.status).toBe("unverified");
    const audited = {
      ...result,
      n: 1,
      checkedWith: [],
      retracted: false,
      hasAbstract: false,
      cited: true,
      current: ref(1),
      replacement: null,
    };
    expect(needsReplacement(audited, null)).toBe(false);
  });
  it("does not verify a retracted paper", () => {
    expect(judge({ retracted: true }).status).toBe("partial");
  });
});

describe("citations", () => {
  it("finds each cited sentence and expands ranges", () => {
    const found = citedSentences([
      { heading: "Intro", body: "No source here. Delays are common [1], [3-4]. Next one [2]." },
    ]);
    expect(found.map((f) => f.refs)).toEqual([[1, 3, 4], [2]]);
  });
  it("lists only cited references, numbered by first use", () => {
    const settled = settleCitations(["B [3]. A [1, 9]."], [ref(1), ref(2), ref(3)]);
    expect(settled.texts[0]).toBe("B [1]. A [2].");
    expect(settled.references.map((r) => r.doi)).toEqual(["10.1000/3", "10.1000/1"]);
  });
  it("leaves no empty LaTeX bibliography", () => {
    const tex = "\\begin{thebibliography}{99}\\end{thebibliography}\\end{document}";
    expect(settleLatex(tex, new Map(), [], "ieee")).toBe("\\end{document}");
    expect(latexBibliography([ref(1)], "ieee")).toContain("\\bibitem{ref1}");
  });
});

describe("IEEE formatting", () => {
  it("keeps compound family names and hyphenated initials", () => {
    const text = formatReference(
      ref(1, { authors: ["Jean-Pierre van der Berg"], families: ["van der Berg"] }),
    );
    expect(text).toContain("J.-P. van der Berg");
    expect(text).toContain("vol. 1, no. 2, pp. 3–9, 2020");
  });
  it("uses article numbers and marks proceedings", () => {
    expect(formatReference(ref(1, { pages: "", articleNumber: "e77" }))).toContain("Art. no. e77");
    expect(formatReference(ref(1, { type: "proceedings-article" }))).toContain(
      "in Journal of Tests",
    );
  });
});

describe("finding sources", () => {
  const topic = "Prior Authorization Workflow Automation";
  it("scores on-topic papers and drops coincidental matches", () => {
    expect(topicScore(topic, "Automating prior authorization with AI", "")).toBeGreaterThan(0);
    expect(topicScore(topic, "A workflow for protein imaging", "Cells were stained.")).toBe(0);
  });
  it("ties stray keywords to the topic", () => {
    expect(searchQueries(topic, "React")).toContain("Prior Authorization React");
    expect(searchQueries(topic, "React")).not.toContain("React");
  });
  it("leaves out preprints and retracted papers", async () => {
    const works: Record<string, object> = {
      "10.1/good": { type: "journal-article" },
      "10.1/preprint": { type: "posted-content" },
      "10.1/retracted": { type: "journal-article", "updated-by": [{ type: "retraction" }] },
    };
    const title = "Prior authorization automation in clinics";
    vi.stubGlobal("fetch", async (url: string) => {
      const doi = Object.keys(works).find((d) => decodeURIComponent(url).endsWith(d));
      const body = doi
        ? {
            message: {
              DOI: doi,
              title: [title],
              author: [{ given: "A", family: "B" }],
              ...works[doi],
            },
          }
        : { results: Object.keys(works).map((d) => ({ doi: d, display_name: title })) };
      return new Response(JSON.stringify(body));
    });
    const found = await findVerifiedReferences({ title: topic, keywords: "", want: 5 });
    expect(found.map((f) => f.doi)).toEqual(["10.1/good"]);
  });
  it("reports a DOI unknown to every service", async () => {
    vi.stubGlobal("fetch", async () => new Response("{}", { status: 404 }));
    const check = await checkReference(ref(1));
    expect(check).toMatchObject({ resolver: "missing", registry: "missing", checkedWith: [] });
  });
});
