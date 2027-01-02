/** Keeps the text beside each part complete, specific to the project and free of repeats. */

export interface Explained {
  /** The idea behind the part, taught before the code. */
  concept?: string[] | undefined;
  explanation?: string[] | undefined;
  why?: string[] | undefined;
  example?: string | undefined;
  parameters?:
    | { name?: string | undefined; value?: string | undefined; why?: string | undefined }[]
    | undefined;
}

export const EXPLANATION_RULES =
  "EXPLANATIONS: teach each block properly, the way a patient mentor sitting next to the student would. After reading, the student must be able to explain the block in their own words without asking anyone. Be as long as the block needs: never cut an explanation short to save space, and never pad it. For EVERY block: `concept` = 2-4 bullets that teach the idea behind the block to someone who has never met it, before any code is discussed: what the idea is in plain words, how it works step by step, a small everyday or number example that makes it click, and why it is the right idea for THIS part of THIS project. Teach the real concept (for example what a join, a seasonal baseline, a train/test split, an API route or a risk score is), not the syntax. Write each as a plain label of 2-5 words, then ' — ', then 1-3 full sentences. Return an empty array only when the block holds no idea worth teaching, such as installing packages, or when an earlier block or section already taught it. `explanation` = usually 3-6 bullets that walk through the block in the order it is written, covering every important part of it and skipping none. Write each bullet as a plain label of 2-5 words without backticks, then ' — ', then 1-3 full sentences that say what goes in, what happens to it step by step, and what comes out, naming the actual function, column, file, table or value from this block in `backticks`. A very small block, such as one command, needs only 1-2 bullets. `why` = 2-3 bullets in full sentences: the concrete problem this avoids in THIS project, what would go wrong without it, and how a later step or the final result depends on it. `example` = a worked example in 2-4 sentences that follows one realistic input from this project through the block to its result; say it is an example. `parameters` = every number, threshold or option the student may want to change, with a `why` that says why this value was chosen and what changes if it is raised or lowered; otherwise an empty array. `analogy` = an empty string for every block. Say each fact once: `explanation` is about what this code or document does, not the concept again, and `why` and `example` must add something new, and nothing may merely restate the title. TEST every sentence: if it would still be true pasted under another project's work, it is too vague, so rewrite it with the real names. BAD: 'Add two small functions to find likely fields by name.' GOOD: 'Find the churn column — `find_churn_field(df)` goes through the column names one by one and compares each, in lowercase, with `churn`, `is_churn` and `churned`. It returns the first match, or `None` when there is none, so the notebook can tell you the column is missing instead of crashing.' Use everyday words, and explain every technical word in brackets the first time it appears. Never present a number as a measured result unless it was really measured. `walkthrough`: completed = 3-5 bullets, each a full sentence naming what now exists or works and what it is used for; whats_next = 1-2 bullets saying what the next step does with this one's output; analogy = ONE everyday comparison for the whole step. Insights: 2-4, each a specific mistake to avoid here and how to notice it. business_connection: 2-3 sentences.";

export const EXPLANATION_REVIEW = `Check the text beside each block against the finished code or document and rewrite it until it follows these rules: expand anything thin, add any important part it skips, correct anything that no longer matches, and remove filler and repeats. ${EXPLANATION_RULES}`;

const clean = (lines: string[] | undefined) =>
  (lines ?? []).map((line) => line.trim()).filter(Boolean);

/** The lines for each card, most useful first. */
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
  return { concept: clean(block.concept), what, why: [...clean(block.why), ...choices], example };
}
