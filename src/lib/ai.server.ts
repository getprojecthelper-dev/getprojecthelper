/**
 * Thin wrapper around the Lovable AI Gateway Responses API.
 * Streaming is required (reasoning runs are long); we accumulate the deltas
 * server-side and return parsed JSON.
 */

const GATEWAY_URL = "https://api.openai.com/v1/responses";
export const MODEL = "gpt-6-luna";

export interface UsageMeta {
  userId: string;
  projectId?: string | null;
  feature: string;
}

export interface JsonRequest {
  instructions: string;
  input: string;
  name: string;
  schema: Record<string, unknown>;
  maxOutputTokens?: number;
  /** More thinking for work where a mistake is costly. */
  effort?: "low" | "medium";
  signal?: AbortSignal;
  usage?: UsageMeta;
}

/** Best-effort AI credit accounting — never breaks the user-facing call. */
async function recordUsage(
  meta: UsageMeta | undefined,
  tokens: { input: number; output: number; total: number },
) {
  if (!meta) return;
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("ai_usage_events").insert({
      user_id: meta.userId,
      project_id: meta.projectId ?? null,
      feature: meta.feature,
      model: MODEL,
      input_tokens: tokens.input,
      output_tokens: tokens.output,
      total_tokens: tokens.total,
      // GPT Luna 6: 1K input = 1 credit, 1K output = 5 credits
      credits: Number((tokens.input / 1000 + tokens.output / 200).toFixed(4)),
    });
  } catch (error) {
    console.error("ai usage logging failed", error);
  }
}


export async function generateJson<T>(req: JsonRequest): Promise<T> {
  const apiKey = process.env["OPENAI_API_KEY"];
  if (!apiKey) throw new Error("AI is not configured for this project.");

  // Reserve an estimated cost before the run; settled against real tokens below.
  const { holdCredits, releaseCredits, settleCredits } = await import("@/lib/credits.server");
  const holdId = req.usage ? await holdCredits(req.usage.userId, req.usage.feature, req.usage.projectId) : null;

  const release = async () => {
    if (holdId) await releaseCredits(holdId);
  };

  const res = await fetch(GATEWAY_URL, {
    method: "POST",
    ...(req.signal ? { signal: req.signal } : {}),

    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: MODEL,
      instructions: req.instructions,
      input: req.input,
      ...(req.maxOutputTokens ? { max_output_tokens: req.maxOutputTokens } : {}),
      stream: true,
      reasoning: { effort: req.effort ?? "low", summary: "auto" },
      text: {
        format: {
          type: "json_schema",
          name: req.name,
          strict: true,
          schema: req.schema,
        },
      },
    }),
  });

  if (!res.ok || !res.body) {
    await release();
    const body = await res.text().catch(() => "");
    if (res.status === 429) throw new Error("The AI is busy right now. Please try again in a moment.");
    if (res.status === 402) throw new Error("AI credits are exhausted for this workspace.");
    throw new Error(`AI request failed [${res.status}]: ${body.slice(0, 400)}`);
  }


  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let text = "";
  const tokens = { input: 0, output: 0, total: 0 };

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === "[DONE]") continue;
      try {
        const event = JSON.parse(payload) as {
          type?: string;
          delta?: string;
          response?: {
            output_text?: string;
            usage?: { input_tokens?: number; output_tokens?: number; total_tokens?: number };
          };
        };
        if (event.type === "response.output_text.delta" && typeof event.delta === "string") {
          text += event.delta;
        } else if (event.type === "response.completed" && event.response) {
          if (event.response.output_text) text = event.response.output_text;
          const u = event.response.usage;
          if (u) {
            tokens.input = u.input_tokens ?? 0;
            tokens.output = u.output_tokens ?? 0;
            tokens.total = u.total_tokens ?? tokens.input + tokens.output;
          }
        }
      } catch {
        // ignore keep-alive / partial frames
      }
    }
  }

  await recordUsage(req.usage, tokens);

  // Charge only when a usable answer came back; a cut-off or unreadable reply returns the hold.
  let parsed: T | undefined;
  if (text.trim()) {
    try {
      parsed = JSON.parse(text) as T;
    } catch {
      const start = text.indexOf("{");
      const end = text.lastIndexOf("}");
      if (start >= 0 && end > start) {
        try { parsed = JSON.parse(text.slice(start, end + 1)) as T; } catch { /* unreadable */ }
      }
    }
  }
  if (parsed === undefined) {
    if (holdId) await releaseCredits(holdId);
    throw new Error(text.trim()
      ? "The AI response could not be read. Please try again — no credits were charged."
      : "The AI returned an empty response. Please try again — no credits were charged.");
  }
  if (holdId) await settleCredits(holdId, tokens.input, tokens.output);
  return parsed;
}

export const str = { type: "string" } as const;
export const nullableStr = { type: ["string", "null"] } as const;
export const strArray = { type: "array", items: { type: "string" } } as const;

export function obj(properties: Record<string, unknown>) {
  return {
    type: "object",
    additionalProperties: false,
    properties,
    required: Object.keys(properties),
  };
}
