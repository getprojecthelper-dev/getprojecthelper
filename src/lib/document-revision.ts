/** A writing-quality revision, not a promise to bypass an AI detector. */
export function naturalWritingInstructions(analysis: {
  ai_reasons: string[];
  suggestions: string[];
} | null): string {
  const guidance = [...(analysis?.ai_reasons ?? []), ...(analysis?.suggestions ?? [])]
    .map((item) => item.trim().slice(0, 250))
    .filter(Boolean)
    .slice(0, 6);
  return [
    "Revise the writing to be clearer, more natural and specific to my project. Vary sentence structure, remove repetitive explanations and replace generic or formulaic phrasing with precise language.",
    "Preserve the meaning, title, section structure, technical details, existing citations and project relevance. Do not invent results, sources, personal experiences or unsupported claims. Do not add deliberate errors or promise to bypass AI detectors. Keep the LaTeX consistent with the revised paper.",
    ...(guidance.length ? ["Use these review findings as writing guidance:", ...guidance.map((item) => `- ${item}`)] : []),
  ].join("\n\n");
}