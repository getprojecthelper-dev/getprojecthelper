/**
 * The parts of a README that come from the student's work in the app.
 * Budget, stakeholders, risks, status reports and mentor chats are never used: repositories can be public.
 */

export interface ProjectDetails {
  techStack: unknown;
  dataset: unknown;
  steps: {
    title: string;
    objective: string | null;
    kind: string;
    status: string;
    blocks: unknown;
    insights: unknown;
    business_connection: string | null;
  }[];
  requirements: { code: string; title: string; status: string }[];
  experiments: {
    name: string;
    model: string | null;
    metrics: string | null;
    results: string | null;
  }[];
  tests: { title: string; status: string }[];
  sources: { title: string; authors: string | null; year: number | null; url: string | null }[];
}

export interface ReadmeSection {
  title: string;
  body: string;
  /** Headings that show the student already wrote this part. */
  covered: RegExp;
}

const line = (value: unknown) =>
  typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
const lines = (value: unknown) => (Array.isArray(value) ? value.map(line).filter(Boolean) : []);
const bullets = (items: string[]) => items.map((item) => `- ${item}`).join("\n");
const sentence = (text: string) => (/[.!?…]$/.test(text) ? text : `${text}.`);
const webLink = (value: unknown) => {
  const url = line(value);
  return /^https?:\/\/[^\s<>()]+$/i.test(url) ? url : "";
};
const linked = (text: string, url: string) =>
  url ? `[${text.replace(/[[\]]/g, "\\$&")}](${url})` : text;
const words = (status: string) => line(status).replace(/_/g, " ").toLowerCase();

function datasetText(value: unknown): string {
  if (!value || typeof value !== "object") return "";
  const data = value as Record<string, unknown>;
  const name = line(data["name"]);
  if (!name) return "";
  const facts = [
    ["Source", data["source"]],
    ["Size", data["size"]],
    ["Format", data["format"]],
    ["Good for", data["good_for"]],
    ["Limits", data["bad_for"]],
    ["Watch out for", data["common_mistakes"]],
  ].flatMap(([label, fact]) => (line(fact) ? [`**${label as string}:** ${line(fact)}`] : []));
  return [`**${linked(name, webLink(data["url"]))}**`, bullets(facts)].filter(Boolean).join("\n\n");
}

/** What the project is about goes before the setup steps; progress and results go after them. */
export function detailSections(details: ProjectDetails): {
  about: ReadmeSection[];
  results: ReadmeSection[];
} {
  const { steps } = details;
  const overview = steps.find((step) => step.kind === "overview" && step.status === "confirmed");
  const blocks = (Array.isArray(overview?.blocks) ? overview.blocks : []) as {
    title?: unknown;
    explanation?: unknown;
  }[];
  const brief = (title: RegExp) =>
    lines(blocks.find((block) => title.test(line(block?.title)))?.explanation);
  // Saved as "pandas — Reads the data".
  const tools = brief(/technolog|tools/i).map((tool) => {
    const [name = "", ...reason] = tool.split(" — ");
    return reason.length ? `**${name}:** ${reason.join(" — ")}` : name;
  });
  const work = steps.filter((step) => step.kind !== "overview");
  const learned = steps
    .filter((step) => step.status === "confirmed")
    .flatMap((step) => lines(step.insights));

  const section = (title: string, body: string, covered: RegExp): ReadmeSection[] =>
    body ? [{ title, body, covered }] : [];
  return {
    about: [
      ...section("Problem", brief(/problem/i).join("\n\n"), /problem|background/i),
      ...section("Solution", brief(/solution|approach/i).join("\n\n"), /solution|approach/i),
      ...section("Why it matters", line(overview?.business_connection), /why|impact|business/i),
      ...section(
        "Objectives",
        bullets(brief(/objective|criteria/i)),
        /objective|goal|success criteria/i,
      ),
      ...section(
        "Built with",
        bullets(tools.length ? tools : lines(details.techStack)),
        /built with|tech|tools|stack|librar/i,
      ),
      ...section("Dataset", datasetText(details.dataset), /dataset|data source/i),
    ],
    results: [
      ...section(
        "Progress",
        work
          .map(({ title, objective, status }) => {
            const about = line(objective);
            return `- [${status === "confirmed" ? "x" : " "}] **${line(title)}**${about ? `: ${about}` : ""}`;
          })
          .join("\n"),
        /progress|roadmap|status/i,
      ),
      ...section(
        "Requirements",
        bullets(
          details.requirements.map(
            ({ code, title, status }) => `**${line(code)}** ${line(title)} (${words(status)})`,
          ),
        ),
        /requirements?$/i,
      ),
      ...section(
        "Experiments",
        bullets(
          details.experiments.map(({ name, model, metrics, results }) => {
            const facts = [
              line(model) && `Model: ${line(model)}`,
              line(metrics) && `Metrics: ${line(metrics)}`,
              line(results) && `Result: ${line(results)}`,
            ].filter((fact): fact is string => Boolean(fact));
            return [`**${line(name)}.**`, ...facts.map(sentence)].join(" ");
          }),
        ),
        /experiment|^results/i,
      ),
      ...section(
        "Tests",
        bullets(details.tests.map(({ title, status }) => `${line(title)} (${words(status)})`)),
        /\btest(s|ing)?\b/i,
      ),
      ...section(
        "Findings and notes",
        bullets([...new Set(learned)]),
        /finding|insight|^notes|limitation/i,
      ),
      ...section(
        "References",
        details.sources
          .map(({ title, authors, year, url }, index) => {
            const parts = [line(authors), year ? String(year) : ""].filter(Boolean).join(", ");
            return `${index + 1}. ${linked(line(title), webLink(url))}${parts ? `. ${parts}` : ""}`;
          })
          .join("\n"),
        /reference|bibliograph|^sources/i,
      ),
    ],
  };
}
