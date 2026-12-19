import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { z } from "zod";

import { DOMAINS } from "@/lib/project-domain";

export interface IdeaSuggestion {
  title: string;
  summary: string;
  stack: string;
  level: "Beginner" | "Intermediate" | "Advanced";
  /** One of the app's project domains, so a picked idea can skip straight ahead. */
  domain: string;
}

/*
 * The homepage search is open to visitors, so the AI cost is ours. Each
 * visitor gets a small number of lookups per window, and repeated queries are
 * answered from a short-lived cache. Both live in this server instance's
 * memory: a best-effort guard, not a hard global quota.
 */
const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_WINDOW = 25;
const hits = new Map<string, number[]>();
const cache = new Map<string, { at: number; ideas: IdeaSuggestion[] }>();
const CACHE_MS = 60 * 60 * 1000;

function allow(key: string) {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_PER_WINDOW) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) hits.clear();
  return true;
}

const normalise = (q: string) => q.toLowerCase().replace(/\s+/g, " ").trim();

export const suggestIdeasForSearch = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({ query: z.string().trim().min(3).max(80) }).parse(input),
  )
  .handler(async ({ data }): Promise<{ ideas: IdeaSuggestion[]; limited: boolean }> => {
    const key = normalise(data.query);
    const cached = cache.get(key);
    if (cached && Date.now() - cached.at < CACHE_MS) return { ideas: cached.ideas, limited: false };

    const visitor =
      getRequestHeader("cf-connecting-ip") ??
      getRequestHeader("x-forwarded-for")?.split(",")[0]?.trim() ??
      "unknown";
    if (!allow(visitor)) return { ideas: [], limited: true };

    const { generateJson, obj, str } = await import("@/lib/ai.server");
    try {
      const result = await generateJson<{ ideas: IdeaSuggestion[] }>({
        name: "project_ideas",
        maxOutputTokens: 900,
        instructions: `You suggest buildable student and portfolio project ideas for GetProjectHelper, a platform that takes an idea through planning, datasets, research papers, code and documentation.
Given what the visitor is typing, return exactly 5 distinct, specific, realistic project ideas related to it. Titles are short (max 8 words) and concrete, not generic. Summary is one plain sentence (max 22 words) saying what the project does. Stack names 2-4 key technologies. Level is Beginner, Intermediate or Advanced. Domain is the closest of: ${DOMAINS.map((d) => `${d.value} (${d.label})`).join(", ")}. If the text is not about a project or topic, interpret it as a domain of interest. Never include anything unsafe or unrelated to software, data or engineering projects.`,
        input: `Visitor typed: ${data.query}`,
        schema: obj({
          ideas: {
            type: "array",
            items: obj({
              title: str,
              summary: str,
              stack: str,
              level: { type: "string", enum: ["Beginner", "Intermediate", "Advanced"] },
              domain: { type: "string", enum: DOMAINS.map((d) => d.value) },
            }),
          },
        }),
      });
      const ideas = (result.ideas ?? []).slice(0, 5);
      cache.set(key, { at: Date.now(), ideas });
      if (cache.size > 2000) cache.clear();
      return { ideas, limited: false };
    } catch (error) {
      console.error("idea search failed", error);
      return { ideas: [], limited: false };
    }
  });
