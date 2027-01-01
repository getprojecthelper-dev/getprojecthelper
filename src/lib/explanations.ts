/** Keeps the text beside each part short, exact and free of repeats. */

export interface Explained {
  explanation?: string[] | undefined;
  why?: string[] | undefined;
  example?: string | undefined;
  parameters?:
    | { name?: string | undefined; value?: string | undefined; why?: string | undefined }[]
    | undefined;
}

export const EXPLANATION_RULES =
  "EXPLANATIONS: say little and be exact. For EVERY block: `explanation` = 1-3 bullets, each ONE sentence of at most 18 words, that name the actual function, column, file, table or value from this block in `backticks` and say what goes in and what comes out. `why` = exactly ONE sentence naming the concrete problem this avoids in THIS project. `example` = ONE line with a real input and its result, written as input → result. `parameters` = only numbers, thresholds or options the student may want to change, at most 3, with a one-sentence `why`; otherwise an empty array. `analogy` = an empty string for every block. Say each fact once: nothing in `why` or `example` may repeat a bullet, and nothing may restate the title. TEST every sentence: if it would still be true pasted under another project's work, it is too vague, so rewrite it with the real names. BAD: 'Add two small functions to find likely fields by name.' GOOD: '`find_churn_field(df)` returns the first column named `churn`, `is_churn` or `churned`, or `None`.' Use everyday words and explain a technical word in brackets the first time. Never present a number as a measured result unless it was really measured. `walkthrough`: completed = 2-3 bullets naming what now exists or works; whats_next = 1 bullet; analogy = ONE everyday comparison for the whole step in one sentence. Insights: at most 2, each a specific mistake to avoid here. business_connection: 1 sentence.";

export const EXPLANATION_REVIEW = `Rewrite the text beside each block until it follows these rules, cutting filler and repeats. ${EXPLANATION_RULES}`;

const LIMIT = { what: 3, why: 1, choices: 3 };
const clean = (lines: string[] | undefined) =>
  (lines ?? []).map((line) => line.trim()).filter(Boolean);

/** The reply can still run long, so the limits are applied here too. */
export function trimExplanations<T extends Explained>(blocks: T[]): T[] {
  return blocks.map((block) => ({
    ...block,
    explanation: clean(block.explanation).slice(0, LIMIT.what),
    why: clean(block.why).slice(0, LIMIT.why),
    parameters: (block.parameters ?? []).slice(0, LIMIT.choices),
    analogy: "",
  }));
}

/** The lines for each card, most useful first. The cards tuck away what doesn't fit. */
export function readExplanation(block: Explained) {
  const example = block.example?.trim() ?? "";
  // Older steps gave the same example twice, once as a bullet.
  const what = clean(block.explanation).filter(
    (line) => !(example && /^for example\b/i.test(line)),
  );
  // The choices are reasons too, so they follow the main one.
  const choices = (block.parameters ?? []).flatMap(({ name, value, why }) => {
    if (!name && !value) return why ? [why] : [];
    const label = [name && `**${name}**`, value && `\`${value.replaceAll("`", "")}\``];
    return [[label.filter(Boolean).join(" "), why].filter(Boolean).join(" — ")];
  });
  return { what, why: [...clean(block.why), ...choices], example };
}
