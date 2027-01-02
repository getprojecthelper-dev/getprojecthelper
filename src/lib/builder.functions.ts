import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import { generateJson, nullableStr, obj, str, strArray } from "@/lib/ai.server";
import { getPlaybook, PM_ARTIFACT_PLAN, type PmProfile } from "@/lib/domain-playbooks";
import { pickFresh, varietyBrief } from "@/lib/idea-variety";
import {
  buildRemainingSteps,
  buildRoadmap,
  isKeptStep,
  ROADMAP_RULES,
  type PlannedRequirement,
  type PlannedStep,
} from "@/lib/roadmap";
import {
  CODE_ACCURACY_INSTRUCTIONS,
  CODE_CHECK_INSTRUCTIONS,
  codeLevelInstructions,
  PROJECT_CONTEXT_INSTRUCTIONS,
  savedCodeContext,
} from "@/lib/code-quality";
import { EXPLANATION_REVIEW, EXPLANATION_RULES } from "@/lib/explanations";
import { fixedPartIndex, fixRounds, partsWithFixes, stepFixes } from "@/lib/fix-history";
import { placeFixes, syncProjectWorkspace } from "@/lib/project-workspace.server";

export interface SuggestedProject {
  title: string;
  description: string;
  tech_stack: string[];
  difficulty: string;
  /** 0-100 — how strong this project is against current market/hiring trends. */
  market_score: number;
  /** One short sentence: why the market rates it that way. */
  market_reason: string;
  /** 2-4 short trend/standard tags, e.g. "AI adoption", "Cloud-first". */
  market_signals: string[];
}

export interface DatasetOption {
  name: string;
  source: string;
  url: string;
  size: string;
  format: string;
  good_for: string;
  bad_for: string;
  common_mistakes: string;
}

export interface ResearchPaper {
  title: string;
  authors: string;
  year: string;
  venue: string;
  url: string;
  pdf_url: string | null;
  downloadable: boolean;
  summary: string;
  relevance: string;
}

export interface CodeBlock {
  title: string;
  code: string;
  /** "What we did" — plain bullets. */
  explanation: string[];
  /** "Why we did it" — plain bullets. */
  why?: string[];
  /** "Why these settings" — the key choices made in this part. */
  parameters?: { name: string; value: string; why: string }[];
  /** One tiny concrete example with real values. */
  example?: string;
  /** One short everyday analogy for this part. */
  analogy?: string;
  /** Which file this part belongs in, e.g. "src/app.py" or "requirements.txt". */
  file?: string;
  /** "create" | "modify" | "run" — what the student does with it. */
  action?: string;
}

export interface StructureFile {
  path: string;
  content: string;
}

/** Plain-language recap shown under a finished step. */
export interface Walkthrough {
  completed: string[];
  whats_next: string[];
  analogy: string;
}

export interface SectionContent {
  language: string;
  blocks: CodeBlock[];
  insights: string[];
  business_connection: string;
  structure: string | null;
  files: StructureFile[];
  walkthrough: Walkthrough;
}

const DATA_DOMAINS = ["data_science", "analytics", "ml_ai", "research"];
export const isDataDomain = (domain: string) => DATA_DOMAINS.includes(domain);

/* ------------------------------------------------------------------ */
/* 1. Suggest related projects (paginated)                             */
/* ------------------------------------------------------------------ */

export const suggestProjects = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        idea: z
          .string()
          .trim()
          .default("")
          .transform((v) => v.slice(0, 600)),
        jobDescription: z
          .string()
          .trim()
          .default("")
          .transform((v) => v.slice(0, 6000)),
        skills: z
          .string()
          .trim()
          .default("")
          .transform((v) => v.slice(0, 600)),
        domain: z.string().min(1).max(40),
        difficulty: z.enum(["easy", "intermediate", "hard"]).optional(),
        page: z.number().int().min(1).max(20),
        exclude: z.array(z.string().max(300)).max(200).default([]),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const wanted = data.difficulty ?? "any";
    const buildsCode = getPlaybook(data.domain).buildsCode;
    const stackRule = buildsCode
      ? "Tech stack: 5-8 concrete tools/libraries."
      : "This domain involves NO programming. Never propose apps, websites, dashboards to code, ML models, or any software to be built, and never list programming languages, frameworks or libraries. Propose real-world projects that are planned, coordinated and delivered by a manager (events, construction/site works, product launches, process improvement, migrations, campaigns, community or campus initiatives). The `tech_stack` field must instead list 5-8 methods, artefacts and standard PM tools (e.g. WBS, Gantt schedule, RACI matrix, risk register, earned value, stakeholder plan, MS Project, Trello).";
    const domainRule =
      data.domain === "cybersecurity"
        ? " CYBERSECURITY SAFETY: Propose defensive or educational projects only, with explicit authorization and local lab, mock or synthetic data targets. Safe examples include secure-configuration checks, log analysis, dependency auditing and phishing-awareness training with synthetic examples. Never propose credential harvesting, malware, stealth, persistence, evasion, exfiltration, destructive testing, denial-of-service or attacks on public or third-party systems. State the authorized scope in each description."
        : "";
    const jobRule = data.jobDescription
      ? " The student pasted a job description: every project must be a portfolio piece that proves the exact skills, tools and responsibilities that job asks for. In the description, say plainly which requirement from the job each project demonstrates."
      : "";
    const skillsRule = data.skills
      ? " The student listed skills they already have or want to practise: every project must genuinely exercise those skills, and the description should name which of them it uses. Do not propose projects that ignore the listed skills."
      : "";
    // A student never needs a project they already have.
    const { data: owned } = await context.supabase
      .from("projects")
      .select("name")
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(40);
    const shown = [...(owned ?? []).map((project) => project.name), ...data.exclude];
    const hasTopic = Boolean(data.idea || data.jobDescription);
    const result = await generateJson<{ projects: SuggestedProject[] }>({
      usage: { userId: context.userId, feature: "suggest_projects" },
      name: "project_suggestions",
      instructions: `You are a senior project mentor for students. Propose realistic, portfolio-worthy projects that match the student's idea (if given) and domain. Keep descriptions to 2-3 sentences. ${stackRule}${domainRule}${jobRule}${skillsRule} The difficulty field must be exactly one of: Easy, Intermediate, Hard.

Be original. Most students are offered the same few projects, so never fall back on overused ones such as customer churn, sales or demand forecasting, house prices, stock prices, movie recommendations, sentiment analysis, support-ticket sorting, to-do apps, chat apps or plain online shops unless the student's own idea or job description asks for that subject. Each title names its specific subject. Every idea must still be realistic with data and tools a student can really get.

Also rate each project's MARKET POTENTIAL as a hiring-manager would, judging it against what companies are actually hiring for and paying for right now, and against current professional standards in that field:
- market_score: integer 0-100. Be discriminating — the four projects must have clearly different scores, and at least one should stand out as the strongest. Reserve 85+ for projects that map directly to in-demand roles and modern practice; give 40-60 to generic or dated ideas.
- market_reason: ONE short sentence (max 22 words) explaining the score in terms of current demand, hiring signals or industry standards. Be concrete, no hype.
- market_signals: 2-4 very short tags naming the trend or standard it rides (e.g. "AI copilots", "Cloud-native", "Data governance", "Agile delivery", "PMP-aligned"). No dates, no invented statistics.`,
      input: `Idea: ${data.idea || "(none given — suggest strong projects for the domain)"}\nDomain: ${data.domain}\n${data.skills ? `Student's skills: ${data.skills}\n` : ""}${data.jobDescription ? `Job description to target:\n"""\n${data.jobDescription}\n"""\n` : ""}Requested difficulty: ${wanted}\n${varietyBrief(hasTopic, 6)}\nAlready shown or built (do not repeat or reword): ${shown.join("; ") || "none"}\n\nReturn exactly 6 distinct project ideas, each clearly different in problem and approach from every already-shown idea${data.difficulty ? ` that are all ${data.difficulty} difficulty` : ""}.`,

      schema: obj({
        projects: {
          type: "array",
          items: obj({
            title: str,
            description: str,
            tech_stack: strArray,
            difficulty: str,
            market_score: { type: "integer" },
            market_reason: str,
            market_signals: strArray,
          }),
        },
      }),
    });
    // The model sometimes repeats earlier ideas, so check them here too.
    return pickFresh(result.projects, shown, 4).map((p) => ({
      ...p,
      market_score: Math.max(0, Math.min(100, Math.round(Number(p.market_score) || 0))),
      market_signals: (p.market_signals ?? []).slice(0, 4),
    }));
  });

/* ------------------------------------------------------------------ */
/* 1b. Find research papers for the chosen project                     */
/* ------------------------------------------------------------------ */

export const findResearchPapers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        title: z.string().trim().min(2).max(200),
        description: z.string().trim().max(2000),
        domain: z.string().max(40),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const { verifyPapers } = await import("@/lib/paper-verify.server");
    try {
      // Search the scholarly index directly so this step does not depend on
      // an AI response or fail when the AI gateway is temporarily unavailable.
      return await verifyPapers([], {
        title: data.title,
        description: data.description,
        domain: data.domain,
      });
    } catch (error) {
      console.error("Research paper lookup failed", error);
      // This step is optional; let the student continue and add references later.
      return [];
    }
  });

/* ------------------------------------------------------------------ */
/* 2. Find datasets for a data-oriented project                        */
/* ------------------------------------------------------------------ */

export const findDatasets = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        title: z.string().trim().min(2).max(200),
        description: z.string().trim().max(2000),
        domain: z.string().max(40),
        page: z.number().int().min(1).max(20).default(1),
        exclude: z.array(z.string().max(500)).max(120).default([]),
        excludeNames: z.array(z.string().max(300)).max(120).default([]),
      })
      .parse(input),
  )
  .handler(async ({ data, context }): Promise<DatasetOption[]> => {
    // Datasets come from real catalogue searches and each link is checked
    // live; the model only writes the advice notes for datasets that exist.
    const { findDatasetPage } = await import("@/lib/dataset-search.server");
    const found = await findDatasetPage({
      title: data.title,
      description: data.description,
      exclude: data.exclude,
      excludeNames: data.excludeNames,
      count: 4,
    });
    if (!found.length) return [];

    let notes: { good_for: string; bad_for: string; common_mistakes: string }[] = [];
    try {
      const result = await generateJson<{
        notes: { good_for: string; bad_for: string; common_mistakes: string }[];
      }>({
        usage: { userId: context.userId, feature: "find_datasets" },
        name: "dataset_notes",
        instructions:
          "For each dataset listed, in the same order, write one short sentence each: what it is good for in this project, what it is bad for or lacks, and a common mistake students make with this kind of data. Base this only on the name, source, size and description given; do not invent statistics.",
        input: `Project: ${data.title}\nDescription: ${data.description}\n\nDatasets:\n${found
          .map(
            (d, i) =>
              `${i + 1}. ${d.name} (${d.source}${d.size ? `, ${d.size}` : ""}) — ${d.description || "no description"}`,
          )
          .join("\n")}`,
        schema: obj({
          notes: {
            type: "array",
            items: obj({ good_for: str, bad_for: str, common_mistakes: str }),
          },
        }),
      });
      notes = result.notes ?? [];
    } catch (error) {
      console.error("dataset notes failed", error);
    }

    return found.map((d, i) => ({
      name: d.name,
      source: d.source,
      url: d.url,
      size: d.size || "Size on source page",
      format: d.format || "See source page",
      good_for:
        notes[i]?.good_for || d.description.slice(0, 160) || "Check the source page for details.",
      bad_for: notes[i]?.bad_for || "Check coverage and licence before relying on it.",
      common_mistakes:
        notes[i]?.common_mistakes || "Using it without checking missing values and label quality.",
    }));
  });

/* ------------------------------------------------------------------ */
/* 3. Create the project and plan its implementation sections          */
/* ------------------------------------------------------------------ */

const planSchema = obj({
  requirements: { type: "array", items: obj({ title: str, detail: str }) },
  sections: {
    type: "array",
    items: obj({
      title: str,
      question: str,
      objective: str,
      kind: str,
      covers: { type: "array", items: { type: "integer" } },
    }),
  },
});

const STEP_TITLES =
  "TITLES MUST BE VERY SIMPLE, everyday language a beginner instantly understands, 2-5 words. Never use jargon-heavy titles.";

export const createGuidedProject = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        idea: z
          .string()
          .trim()
          .transform((value) => value.slice(0, 600)),
        jobDescription: z
          .string()
          .trim()
          .default("")
          .transform((value) => value.slice(0, 6000)),
        domain: z.string().max(40),
        title: z.string().trim().min(2).max(200),
        description: z.string().trim().max(3000),
        techStack: z.array(z.string()).max(20),
        dataset: z
          .object({
            name: z.string(),
            source: z.string(),
            url: z.string(),
            size: z.string(),
            format: z.string(),
            good_for: z.string(),
            bad_for: z.string(),
            common_mistakes: z.string(),
          })
          .nullable(),
        papers: z
          .array(
            z.object({
              title: z.string(),
              authors: z.string(),
              year: z.string(),
              venue: z.string(),
              url: z.string(),
              pdf_url: z.string().nullable(),
              downloadable: z.boolean(),
              summary: z.string(),
              relevance: z.string(),
            }),
          )
          .max(10)
          .default([]),
        codeComplexity: z.enum(["easy", "intermediate", "advanced"]).default("intermediate"),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const playbook = getPlaybook(data.domain);
    const isPm = data.domain === "project_management";

    // Project Management projects always follow the same professional artifact
    // sequence (charter → ... → lessons learned), so the plan is fixed and the
    // AI only classifies the project profile.
    let pmProfile: PmProfile | null = null;
    let plan: { requirements: PlannedRequirement[]; sections: PlannedStep[] };

    if (isPm) {
      pmProfile = await generateJson<PmProfile>({
        usage: { userId, feature: "plan_sections" },
        name: "pm_profile",
        instructions:
          "You are a PMP-certified project manager. Classify the student's project. `industry` is the real-world industry it belongs to (e.g. Cybersecurity, Construction, Healthcare, Education, Retail). `methodology` is the best-fit delivery methodology (Agile, Scrum, Waterfall, Hybrid, Kanban, PRINCE2) — name it and nothing else. `duration` is a realistic student-project duration in weeks, written like '12 weeks'. No code, no software talk.",
        input: `Project: ${data.title}\nDescription: ${data.description}\nTools & methods: ${data.techStack.join(", ")}`,
        schema: obj({ industry: str, methodology: str, duration: str }),
      });
      plan = { requirements: [], sections: PM_ARTIFACT_PLAN };
    } else {
      plan = await generateJson<typeof plan>({
        usage: { userId, feature: "plan_sections" },
        name: "implementation_plan",
        instructions: `You break a student project into simple, sequential steps. ${STEP_TITLES} ${ROADMAP_RULES} Each section must build on the previous one. The FIRST section must be titled 'Problem Statement' and have kind 'overview' — it is an explanation-only section (problem, solution, approach, objective), never code. AT MOST ONE section may have kind 'structure' (the project folder/file layout) — never plan two structure sections, and never repeat the folder tree in another section. ${playbook.planInstructions} Keep 'question' and 'objective' in plain, short language too.`,
        input: `Project: ${data.title}\nStudent's own idea: ${data.idea || "none given"}\nDescription: ${data.description}\nDomain: ${data.domain}\n${data.jobDescription ? `Job description this project must prove skills for:\n"""\n${data.jobDescription}\n"""\n` : ""}Tech stack: ${data.techStack.join(", ")}\nDataset: ${data.dataset ? `${data.dataset.name} (${data.dataset.source}, ${data.dataset.format})` : "none"}\nExamples of what projects in this domain produce (ideas only, not a list of steps): ${playbook.deliverables.join("; ")}\n${playbook.buildsCode ? "" : "This domain produces documents and plans, NOT software. Do not plan any coding sections.\n"}\nReturn every requirement, then the sections in execution order that together deliver all of them.`,

        schema: planSchema,
      });
    }

    const { data: project, error } = await supabase
      .from("projects")
      .insert({
        user_id: userId,
        name: data.title,
        description: data.description,
        domain: data.domain,
        idea: data.idea,
        tech_stack: data.techStack,
        dataset: data.dataset,
        builder_step: "build",
        template: data.domain,
        purpose: "academic",
        current_stage: "development",
        pm_profile: pmProfile ? { ...pmProfile } : null,
        code_complexity: playbook.buildsCode ? data.codeComplexity : "intermediate",
      })
      .select("id")
      .single();

    if (error?.message?.includes("project_limit_reached"))
      throw new Error(
        "You have reached the active-project limit for your plan. Finish a project or upgrade on the Pricing page.",
      );
    if (error || !project) throw new Error("The project could not be created.");

    const rows = buildRoadmap(plan.sections, plan.requirements, playbook.buildsCode).map(
      (step, index) => ({
        ...step,
        user_id: userId,
        project_id: project.id,
        position: index,
        status: "pending",
      }),
    );

    const { error: sectionError } = await supabase.from("build_sections").insert(rows);
    if (sectionError) throw new Error("The implementation sections could not be saved.");

    if (data.papers.length > 0) {
      await supabase.from("research_sources").insert(
        data.papers.map((p) => ({
          user_id: userId,
          project_id: project.id,
          title: p.title,
          authors: p.authors || null,
          year: Number.parseInt(p.year, 10) || null,
          source_type: "paper",
          url: p.pdf_url ?? p.url,
          notes: [p.summary, p.relevance].filter(Boolean).join("\n\n") || null,
        })),
      );
    }

    return { projectId: project.id };
  });

/** Plans the unbuilt steps of a project again. Everything already built stays as it is. */
export const updateSteps = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ projectId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const [{ data: project }, { data: steps }, { data: files }] = await Promise.all([
      supabase
        .from("projects")
        .select("id,name,idea,description,domain,tech_stack,dataset")
        .eq("id", data.projectId)
        .eq("user_id", userId)
        .maybeSingle(),
      supabase
        .from("build_sections")
        .select("id,position,title,objective,kind,status")
        .eq("project_id", data.projectId)
        .order("position"),
      supabase
        .from("project_workspace_entries")
        .select("path,type")
        .eq("project_id", data.projectId),
    ]);
    if (!project || !steps?.length) throw new Error("Project not found.");
    if (project.domain === "project_management")
      throw new Error("Project management plans always use the same deliverables.");

    const playbook = getPlaybook(project.domain);
    const kept = steps.filter(isKeptStep);
    const replaced = steps.filter((step) => !isKeptStep(step));
    const describe = (list: typeof steps) =>
      list.map((step) => `- ${step.title}: ${step.objective ?? ""}`).join("\n") || "none";
    const paths = (files ?? []).filter((f) => f.type !== "directory").map((f) => `- ${f.path}`);
    const dataset = project.dataset as { name?: string; source?: string } | null;

    const plan = await generateJson<{
      requirements: PlannedRequirement[];
      sections: PlannedStep[];
    }>({
      usage: { userId, projectId: project.id, feature: "plan_sections" },
      name: "remaining_plan",
      instructions: `You plan the remaining steps of a student project that has already started. ${STEP_TITLES} ${ROADMAP_RULES} ${playbook.planInstructions} THIS PROJECT HAS ALREADY STARTED, and these rules win over the ones above: the KEPT STEPS stay exactly as they are, so never return them, an overview, or a 'structure' section. In \`requirements\`, list only what the kept steps do not already deliver. In \`sections\`, return only the steps that come after the kept ones, all with kind 'step'; every requirement must be covered by one of them, including the first. The OLD UNBUILT STEPS are being replaced: keep their good ideas, but do not copy their number. When PROJECT FILES are listed, build the steps around those exact files, name the file each step writes in its 'objective', and leave no planned file without a step. Return two empty lists only if the kept steps already deliver the whole project. Keep 'question' and 'objective' in plain, short language.`,
      input: `Project: ${project.name}\nStudent's own idea: ${project.idea || "none given"}\nDescription: ${project.description ?? ""}\nDomain: ${project.domain}\nTech stack: ${((project.tech_stack as string[] | null) ?? []).join(", ")}\nDataset: ${dataset?.name ? `${dataset.name} (${dataset.source ?? ""})` : "none"}\n${playbook.buildsCode ? "" : "This domain produces documents and plans, NOT software. Do not plan any coding sections.\n"}\nKEPT STEPS:\n${describe(kept)}\n\nOLD UNBUILT STEPS:\n${describe(replaced)}\n\nPROJECT FILES:\n${paths.join("\n") || "none yet"}`,
      schema: planSchema,
    });

    const next = buildRemainingSteps(plan.sections, plan.requirements);
    // An empty plan is only right when nothing was left to build.
    if (!next.length) {
      if (replaced.length) throw new Error("The steps could not be updated. Please try again.");
      return { total: kept.length };
    }

    const start = Math.max(-1, ...kept.map((step) => step.position)) + 1;
    const { data: added, error } = await supabase
      .from("build_sections")
      .insert(
        next.map((step, index) => ({
          ...step,
          user_id: userId,
          project_id: project.id,
          position: start + index,
          status: "pending",
        })),
      )
      .select("id");
    if (error || !added) throw new Error("The new steps could not be saved.");

    if (replaced.length) {
      // Only steps that are still unbuilt, in case one was generated in another tab meanwhile.
      const { error: removeError } = await supabase
        .from("build_sections")
        .delete()
        .in(
          "id",
          replaced.map((step) => step.id),
        )
        .eq("status", "pending");
      if (removeError) {
        await supabase
          .from("build_sections")
          .delete()
          .in(
            "id",
            added.map((step) => step.id),
          );
        throw new Error("The steps could not be updated. Please try again.");
      }
    }
    return { total: kept.length + next.length };
  });

/* ------------------------------------------------------------------ */
/* 4. Generate / fix a single section                                  */
/* ------------------------------------------------------------------ */

const sectionFields = {
  language: str,
  blocks: {
    type: "array",
    items: obj({
      title: str,
      code: str,
      concept: strArray,
      explanation: strArray,
      why: strArray,
      parameters: {
        type: "array",
        items: obj({ name: str, value: str, why: str }),
      },
      file: str,
      action: str,
      example: str,
      analogy: str,
    }),
  },
  insights: strArray,
  business_connection: str,
  structure: nullableStr,
  files: {
    type: "array",
    items: obj({ path: str, content: str }),
  },
  walkthrough: obj({
    completed: strArray,
    whats_next: strArray,
    analogy: str,
  }),
};

const sectionSchema = obj(sectionFields);

/**
 * A fix never rewrites the original section. It returns only the parts that had
 * a problem, re-issued as new "fixed" parts that keep their original part number.
 */
const fixSchema = obj({
  language: str,
  diagnosis: str,
  error_explained: str,
  fixed_blocks: {
    type: "array",
    items: obj({
      part_number: { type: "number" },
      title: str,
      code: str,
      explanation: strArray,
      file: str,
      action: str,
    }),
  },
  changes: {
    type: "array",
    items: obj({
      file: str,
      part: str,
      what_changed: str,
      why: str,
      removed: strArray,
      added: strArray,
    }),
  },
});

interface OverviewContent {
  problem_statement: string;
  solution: string;
  tech_stack: { name: string; reason: string }[];
  objectives: string[];
  insights: string[];
  business_connection: string;
}

const joinBlocks = (blocks: CodeBlock[]) =>
  (blocks ?? []).map((b) => `# ${b.title}\n${b.code}`).join("\n\n");

interface SectionRow {
  id: string;
  position: number;
  title: string;
  question: string | null;
  objective: string | null;
  kind: string;
  code: string | null;
  status: string;
}

async function loadContext(supabase: { from: (t: string) => any }, sectionId: string) {
  const { data: section } = await supabase
    .from("build_sections")
    .select("*")
    .eq("id", sectionId)
    .maybeSingle();
  if (!section) throw new Error("Section not found.");

  const { data: project } = await supabase
    .from("projects")
    .select("*")
    .eq("id", section.project_id)
    .maybeSingle();
  if (!project) throw new Error("Project not found.");

  const { data: previous } = await supabase
    .from("build_sections")
    .select("position,title,objective,code")
    .eq("project_id", section.project_id)
    .lt("position", section.position)
    .order("position");

  const dataset = project.dataset as Record<string, string> | null;
  const priorContext = ((previous ?? []) as SectionRow[])
    .map(
      (p) =>
        `--- Section ${p.position + 1}: ${p.title}\nObjective: ${p.objective ?? ""}\nCode:\n${p.code ?? "(not generated)"}`,
    )
    .join("\n\n");

  // Every step sees what comes next, so its files and functions fit the steps that use them.
  const { data: upcoming } = await supabase
    .from("build_sections")
    .select("position,title,objective")
    .eq("project_id", section.project_id)
    .gt("position", section.position)
    .order("position");
  const roadmap = ((upcoming ?? []) as SectionRow[])
    .map((p) => `- Step ${p.position + 1}: ${p.title} — ${p.objective ?? ""}`)
    .join("\n");

  const playbook = getPlaybook(project.domain as string | null);

  const pm = project.pm_profile as {
    industry?: string;
    methodology?: string;
    duration?: string;
  } | null;
  const codeComplexity =
    (project.code_complexity as "easy" | "intermediate" | "advanced" | null) ?? "intermediate";
  const complexityInstruction = `${codeLevelInstructions(codeComplexity)}\n${CODE_ACCURACY_INSTRUCTIONS}\n${PROJECT_CONTEXT_INSTRUCTIONS}`;
  const brief = `Project: ${project.name}\nStudent's own idea: ${project.idea || "none given"}\nDescription: ${project.description ?? ""}\nDomain: ${project.domain}${pm ? `\nIndustry: ${pm.industry}\nMethodology: ${pm.methodology}\nDuration: ${pm.duration}` : ""}\nTech stack: ${(project.tech_stack as string[] | null)?.join(", ") ?? ""}\nDataset: ${dataset ? `${dataset["name"]} — ${dataset["source"]} (${dataset["format"]}, ${dataset["size"]}) ${dataset["url"]}` : "none"}\nTypical deliverables for this domain: ${playbook.deliverables.join("; ")}\n${playbook.buildsCode ? complexityInstruction : "IMPORTANT: this domain produces documents, plans and tables — NOT software. Never write programming code."}\nCONCISENESS RULE: write exactly as much code as the task needs — if something can be done correctly in 3 lines, write 3 lines, never pad it into 100. No filler code, no speculative features, no boilerplate that adds nothing.\nREADABILITY RULE: In every student-facing explanatory sentence, use Markdown **bold** for one or two key terms only. Never put Markdown markers inside generated code, terminal commands, or file contents.\n\nPrevious sections:\n${priorContext || "(this is the first section)"}${roadmap ? `\n\nUPCOMING STEPS (${section.kind === "structure" ? "the files you plan must cover every one of these" : "planned for later; prepare for them, but do not build them now"}):\n${roadmap}` : ""}`;

  return {
    section: section as SectionRow & { project_id: string },
    brief,
    playbook,
    domain: (project.domain as string | null) ?? null,
    codeComplexity,
    supabase,
  };
}

const nameWords = (text: string) =>
  new Set(
    text
      .toLowerCase()
      .replace(/\.[a-z]+$/, "")
      .split(/[^a-z]+/)
      .filter((w) => w.length > 2 && !["the", "and", "for", "with", "notebook"].includes(w)),
  );

/** Planned files whose names match this step's title best (empty ones first). */
function stepTargets(title: string, files: { path: string; content: string | null }[]) {
  const want = nameWords(title);
  const scored = files
    .filter((f) => /\.(ipynb|py|js|jsx|ts|tsx|sql|r)$/i.test(f.path))
    .map((f) => {
      const have = nameWords(f.path.split("/").pop() ?? "");
      let hits = 0;
      for (const w of have)
        if ([...want].some((x) => x.startsWith(w.slice(0, 5)) || w.startsWith(x.slice(0, 5))))
          hits += 1;
      return { path: f.path, score: hits + ((f.content ?? "").trim() ? 0 : 0.5) };
    })
    .filter((f) => f.score >= 1)
    .sort((a, b) => b.score - a.score);
  return scored.slice(0, 2).map((f) => f.path);
}

/** Sends any invented path back to an existing planned file. */
function pathRemapper(files: { path: string; content?: string | null }[], targets: string[]) {
  const known = new Set(files.map((f) => f.path));
  return (raw: string) => {
    const [path, ...rest] = raw.split(" — ");
    const clean = (path ?? "").trim().replace(/^\.\//, "");
    if (!files.length || known.has(clean) || clean === "terminal" || /(^|\/)\.env$/.test(clean))
      return raw;
    const ext = clean.split(".").pop();
    const sameName = files.find((f) => f.path.split("/").pop() === clean.split("/").pop());
    const target =
      sameName?.path ??
      targets.find((t) => t.endsWith(`.${ext}`)) ??
      // Last resort: the first planned file of the same kind that is still empty.
      files
        .filter((f) => f.path.endsWith(`.${ext}`) && !(f.content ?? "").trim())
        .map((f) => f.path)
        .sort()[0];
    return target ? [target, ...rest].join(" — ") : raw;
  };
}

/** Numbered notebooks become 01, 02, 03… in their planned order, with no gaps. */
function renumberNotebooks(paths: string[]) {
  const numbered = paths
    .filter((p) => /(^|\/)\d+_[^/]+\.ipynb$/i.test(p))
    .sort((a, b) => parseInt(a.split("/").pop()!, 10) - parseInt(b.split("/").pop()!, 10));
  const width = numbered.length > 99 ? 3 : 2;
  const out = new Map<string, string>();
  numbered.forEach((p, i) => {
    const next = p.replace(
      /(^|\/)\d+_([^/]+)$/,
      (_m, lead: string, rest: string) => `${lead}${String(i + 1).padStart(width, "0")}_${rest}`,
    );
    if (next !== p) out.set(p, next);
  });
  return out;
}

/** Two drafts mapped to the same file keep the longer, more complete one. */
function mergeByPath(files: { path: string; content: string }[]) {
  const out = new Map<string, { path: string; content: string }>();
  for (const f of files) {
    const prev = out.get(f.path);
    if (!prev || (f.content ?? "").length > (prev.content ?? "").length) out.set(f.path, f);
  }
  return [...out.values()];
}

/** The project's files as the student has them now, including their own edits. */
async function loadSavedFiles(supabase: SupabaseClient<Database>, projectId: string) {
  const { data, error } = await supabase
    .from("project_workspace_entries")
    .select("path,content,type")
    .eq("project_id", projectId);
  // Writing code without seeing the project would break what is already there.
  if (error) throw new Error("Couldn't read your project files. Please try again.");
  return (data ?? []).filter((entry) => entry.type !== "directory");
}

export const generateSection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ sectionId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { section, brief, playbook, domain, codeComplexity } = await loadContext(
      supabase as never,
      data.sectionId,
    );

    const isOverview =
      section.kind === "overview" ||
      (section.position === 0 && /problem\s*statement/i.test(section.title));

    if (isOverview) {
      const overview = await generateJson<OverviewContent>({
        usage: {
          userId: context.userId,
          projectId: section.project_id,
          feature: "section_overview",
        },
        name: "section_overview",
        instructions: playbook.buildsCode
          ? "You are a mentor introducing a student project. Write NO CODE AT ALL. Your reader is a first-year student, so use everyday words they can understand immediately. Keep the problem statement to 2 short sentences (maximum 45 words total): say who has the problem, what goes wrong, and why it matters. Keep the solution / approach to 3 short sentences (maximum 60 words total): say what data goes in, what the project does, and what the user sees at the end. Avoid jargon; if an unavoidable technical word appears, explain it in brackets. Give each technology a one-line reason of 12 words or fewer. Give exactly 3 measurable objectives, each 12 words or fewer. Keep every detail concrete to this project and remove generic filler."
          : "You are a mentor introducing a student project that is managed, not programmed. Write NO CODE AT ALL and never mention programming languages or libraries. Your reader is a first-year student, so use everyday words they can understand immediately. Keep the problem statement to 2 short sentences (maximum 45 words total): say who needs help, what is difficult, and why it matters. Keep the approach to 3 short sentences (maximum 60 words total): say what will be done, who will use it, and the expected result. Give each tool, method, or role a one-line reason of 12 words or fewer. Give exactly 3 measurable success criteria, each 12 words or fewer. Avoid jargon and generic filler.",

        input: `${brief}\n\nCURRENT SECTION: ${section.title}\nQuestion: ${section.question ?? ""}\nObjective: ${section.objective ?? ""}`,
        schema: obj({
          problem_statement: str,
          solution: str,
          tech_stack: { type: "array", items: obj({ name: str, reason: str }) },
          objectives: strArray,
          insights: strArray,
          business_connection: str,
        }),
      });

      const blocks = [
        { title: "Problem statement", code: "", explanation: [overview.problem_statement] },
        {
          title: playbook.buildsCode ? "Solution / approach" : "Approach",
          code: "",
          explanation: [overview.solution],
        },
        {
          title: playbook.buildsCode ? "Technology stack" : "Tools, methods and roles",
          code: "",
          explanation: (overview.tech_stack ?? []).map((t) => `${t.name} — ${t.reason}`),
        },
        {
          title: playbook.buildsCode ? "Objectives" : "Success criteria",
          code: "",
          explanation: overview.objectives ?? [],
        },
      ];

      const { error: overviewError } = await supabase
        .from("build_sections")
        .update({
          code: null,
          blocks: JSON.parse(JSON.stringify(blocks)),
          files: [],
          language: "text",
          explanation: blocks.flatMap((b) => b.explanation),
          insights: overview.insights ?? [],
          business_connection: overview.business_connection,
          structure: null,
          walkthrough: null,
          status: "generated",
        })
        .eq("id", section.id);
      if (overviewError) throw new Error("The generated section could not be saved.");

      return { blocks, insights: overview.insights ?? [], language: "text" };
    }

    const isStructure = section.kind === "structure" && playbook.buildsCode;
    const dataProject = isDataDomain(String(domain ?? ""));
    const notebookRule = dataProject
      ? ' NOTEBOOKS MATTER IN THIS PROJECT: put the exploration, analysis and every chart inside a Jupyter notebook. When a part belongs in a notebook, set `file` to the notebook path followed by the cell, in the form "<notebook path from the project structure> — cell: <n>" (use the real notebook names planned for this project), set `action` to "create" for the first cell of that notebook and "modify" afterwards, and keep each cell short: ONE small idea per cell (imports; set the file path; load; inspect shape; inspect columns; drop duplicates; ...), usually 3 to 10 lines and never more than about 15. Split long work into several cells instead of one long cell. Every chart you create must actually be looked at and explained: after a plotting cell, say in the bullets what the student should see in the chart and what it means for the project. Never create a notebook or a plotting script that is then ignored — if a file exists in the plan, this project must use it.'
      : "";
    const task = isStructure
      ? "Produce the project folder/file structure as an ASCII tree in `structure`, AND list the same files in `files`. There is NO fixed file count and NO fixed file names: plan as many files and folders as this exact project needs to be complete (modules for data loading, processing, models, utilities, app, tests, configs, docs — whatever applies), and name every file after its real purpose in this project. ONLY include files this specific project genuinely needs — no speculative folders, no files nothing will ever use. Always include a `.gitignore` with cache, virtual environment, local secret, and OS junk exclusions. Include `requirements.txt` for Python projects with real direct dependencies and pinned versions when known (leave empty only when no external packages are needed); use `package.json` for JavaScript projects. When secrets are needed, include `.env.example` with variable names only, never real values. The tree must be the COMPLETE project: every folder and every file any later step will create or edit. FILE CONTENT AT SETUP: README.md must have the full project-specific overview, setup/run instructions, and folder guide; `.gitignore` must have appropriate exclusions; and requirements.txt or package.json must list only dependencies the project uses. EVERY other file — every source module, config, test and notebook — must be listed in `files` with EMPTY content; the student generates their code later in the matching step. Never put code in notebooks or source files here. Never invent datasets or secrets. All files in the tree must appear in files; empty directories remain in the tree." +
        (dataProject
          ? ' NOTEBOOKS: derive them from the UPCOMING STEPS list — give each analysis, exploration, feature, training or evaluation step its own notebook (merge two steps only when they are truly one piece of work), numbered in roadmap order starting at 01 with no gaps (the overview and structure steps get no notebook, so the first notebook is always 01), and named after that step\'s real topic in snake_case (for example a step "Explore Churn Patterns" becomes notebooks/02_explore_churn_patterns.ipynb). Never use bare generic names such as explore.ipynb, model.ipynb, analysis.ipynb, 01_explore.ipynb or 02_model.ipynb. Likewise every source module must map to a real upcoming step. The number of notebooks and files therefore follows the roadmap, not a template. Do not add extra notebooks that no step owns (no combined "investigation", "check" or "scratch" notebook).'
          : "") +
        " Do not generate terminal blocks, shell commands, or folder-creation code. The app packages the planned files into a ZIP, so set `blocks` to an empty array; the app shows the student how to download, extract, and open the folder."
      : playbook.sectionTask + notebookRule;
    const codeLevel = String(codeComplexity).toLowerCase();
    const selectedLevelInstruction = codeLevelInstructions(codeComplexity);
    const continuityAndVerification = `PROJECT CONTEXT AND VERIFICATION: The selected code level is ${codeLevel}. Use the project brief, roadmap, earlier sections, existing file contents, file paths, dependencies, dataset and selected stack as the source of truth. Before writing, identify dependencies on earlier work and continue existing files without renaming or discarding prior behavior. Keep names, APIs, inputs, outputs and assumptions consistent across steps. Plan the smallest complete change. After drafting, check imports, syntax, names, paths, dependency declarations, data flow, edge cases, and links to previous and next steps. Fix issues before returning. Do not claim code was executed unless it was actually run.`;

    // Code steps write into the files the structure step already planned,
    // never into new files with made-up names.
    const existing =
      isStructure || !playbook.buildsCode ? [] : await loadSavedFiles(supabase, section.project_id);
    const targets = stepTargets(section.title, existing);
    const fileRule = existing.length
      ? `\n\nEXISTING PROJECT FILES (already created; write ONLY into these exact paths and NEVER create a file with any other name, except .env when a secret is needed):\n${existing
          .map(
            (e) => `- ${e.path}${(e.content ?? "").trim() ? "" : " (empty, waiting for its step)"}`,
          )
          .join(
            "\n",
          )}${targets.length ? `\nTHIS STEP WRITES INTO: ${targets.join(", ")}` : ""}\n${savedCodeContext(existing, targets)}`
      : "";

    const draft = await generateJson<SectionContent>({
      usage: { userId: context.userId, projectId: section.project_id, feature: "section_draft" },
      name: "section_content",
      instructions: playbook.buildsCode
        ? `You are a software mentor. ${task} ${selectedLevelInstruction} ${continuityAndVerification} Use simple, friendly language everywhere. The student must be able to read the code top-to-bottom and understand it without help. ALWAYS choose the SIMPLEST logic that achieves the result: plain loops and clear variable names over clever one-liners, comprehensions-in-comprehensions, regex tricks, heavy abstractions or unnecessary classes/design patterns. Short, obvious code beats short, clever code. WRITE INLINE COMMENTS FROM THE STUDENT'S OWN PERSPECTIVE: every comment is written as if the student wrote it while doing the work, in first person present/past — \`# load the dataset i downloaded\`, \`# here i'm cleaning the empty rows\`, \`# i store the total so i can print it later\`. Never write instruction-style comments addressed at the reader (\"This function does X\", \"Now we will initialize the variables\", \"Step 1:\"). Comment the meaningful lines or small groups only, explaining WHY the student did it in plain words (not restating syntax). Use descriptive names so the code reads like English. WRITE IT LIKE A HUMAN, NOT AN AI: the code must read as if a real developer typed it while building this project. Use lowercase, casual comments in a natural voice (e.g. \`# grab the rows we care about\`, \`# quick sanity check\`) instead of formal, uniform, machine-generated comment banners. Do NOT comment every single line mechanically, do NOT use decorative separator lines (####, ====, /* --- */), do NOT add docstring templates with Args/Returns/Raises on trivial functions, and never write filler like \"Step 1:\", \"Initialize variables\", \"This function does X\" repeated in the same shape. Vary sentence length and structure; leave natural blank lines to group related work; use short practical names a person would pick (rows, df, total, user_input) instead of over-descriptive ones (processed_data_dictionary_result). Occasional small pragmatic touches are good: a TODO note, a short inline note about why a simpler approach was chosen. Never mention AI, models, or that the code was generated. Avoid emoji in code and avoid over-polished symmetry — real code is slightly uneven. EVERY block MUST set \`file\` to the exact relative path the code belongs in (e.g. "src/app.py", "requirements.txt", or "terminal" for commands to run) and \`action\` to exactly one of "create", "modify" or "run". Keep file paths consistent with earlier sections — reuse the same path when extending a file. ${EXPLANATION_RULES} SIMPLICITY CONTRACT (never break it): write code a beginner can read, but NEVER remove or weaken the real logic. Keep every step that matters — validation, edge cases, the actual computation — just express it plainly: small named steps instead of one dense line, explicit if/else instead of nested ternaries, a normal loop instead of chained comprehensions, no clever tricks, no unnecessary classes, decorators or abstraction layers, and no exotic library shortcuts when three obvious lines do the same job. Simple on the surface, complete underneath — if simplifying would drop a behaviour, keep the behaviour and add a comment instead. For every coding section, populate \`files\` with COMPLETE updated contents of every file this step creates or changes, including prior imports and logic. Notebook files must be valid notebook JSON containing all cells so far. Terminal commands belong only in blocks with file terminal and action run. Never put shell commands in a source file. ENVIRONMENT VARIABLES: if this part needs an API key, token, database URL, password or any other secret, NEVER hard-code it. Add a dedicated block whose \`file\` is \".env\" listing every variable as KEY=your_value_here with a short comment above each one saying where to get it, load them in code with the standard loader (e.g. python-dotenv + os.getenv), and in the bullets tell the student in plain words to create the .env file, paste their own values in, and add .env to .gitignore. DEPENDENCIES: the first section that introduces any third-party library MUST include a block whose \`file\` is \"requirements.txt\" (or package.json for JS) with the REAL content — one dependency per line, pinned like pandas==2.2.2, only libraries this project actually imports — plus a short terminal block showing \`pip install -r requirements.txt\`. Whenever a later section imports a new library, add a small block that appends it to requirements.txt. Never leave requirements.txt empty outside the structure step. NOTEBOOK CELLS (when the file is a .ipynb): number cells in order and keep them runnable top-to-bottom — cell 1 is always the imports and setup, and no cell may use a variable, dataframe or file that an earlier cell in the SAME notebook did not create. In \`code\`, put the plain cell code, never notebook JSON; only \`files\` holds notebook JSON. When a cell prints or draws something, one \`explanation\` bullet says what the student should look for in it. Never invent columns or files that were not created earlier. COMMENTS: comment the meaningful lines inside the code itself so a beginner can follow it while reading — a short first-person note above each logical group and next to any line that would confuse a newcomer. Return 2-6 blocks.`
        : `You are an experienced practitioner mentoring a student in this domain. ${task} Write NO programming code anywhere. Use simple, friendly language.

ONE DELIVERABLE, ONE PIECE — THIS IS THE MOST IMPORTANT RULE. Return EXACTLY ONE block. That single block holds the COMPLETE, finished deliverable for this section, written continuously from start to end. NEVER split the deliverable into parts, stages or halves. Never write "Part 1", "Part 2", "continued", "first create the file, then paste the next piece", and never ask the student to create the same file twice. A table is NEVER broken across blocks or interrupted by commentary — every table is written once, complete, with all of its rows together. Set the block \`title\` to the deliverable's own name (e.g. "Project Charter", "Risk Register") — no numbering.

FILE: set \`file\` to the plain office file name only, with no section or sheet suffix — "Project Charter.docx" for a document or "Risk Register.xlsx" for a table-based deliverable. Choose .xlsx only when the deliverable really is a table (register, schedule, budget, RACI); otherwise use .docx. REUSE the same file names across the whole project — one charter document, one schedule workbook, one risk workbook — and set \`action\` to "create" the first time that file appears in the project and "modify" when this section adds to a file an earlier section already started.

WRITE IT AS A REAL DOCUMENT in \`code\` using simple markdown so it reads like a page: "# Title" for the document title, "## Heading" for sections, normal paragraphs of plain prose, "- " bullets, and markdown pipe tables for any tabular content (header row, separator row, then every data row). Fill in real, project-specific content — no placeholders like "TBD" or "<insert here>" unless the student genuinely must decide. Keep the flow continuous: headings and paragraphs in the natural reading order of that document.

Never mention terminals, command lines, repositories, code files or developer tools. ${EXPLANATION_RULES}`,

      input: `${brief}\n\n${playbook.buildsCode ? `${continuityAndVerification}\n` : ""}CURRENT SECTION ${section.position + 1}: ${section.title}\nQuestion: ${section.question ?? ""}\nObjective: ${section.objective ?? ""}${fileRule}`,
      schema: sectionSchema,
    });

    // Second, independent review pass — content is checked twice before the
    // student ever sees it.
    const reviewed = await generateJson<SectionContent>({
      usage: { userId: context.userId, projectId: section.project_id, feature: "section_review" },
      effort: playbook.buildsCode ? "medium" : "low",
      name: "section_content",
      instructions: playbook.buildsCode
        ? `You are a strict code reviewer AND a beginner-friendliness reviewer. Before returning anything, mentally RUN the draft line by line and verify the logic actually produces the intended result: check control flow and conditions, variable definition order, function signatures and argument order, imports, indentation/syntax validity, file paths, edge cases (empty input, missing file, division by zero) and that every variable used is defined earlier. Fix anything that would not run or would give a wrong result. ${CODE_CHECK_INSTRUCTIONS} Also review for undefined variables, wrong APIs, data leakage, and continuity breaks with the previous sections. Then SIMPLIFY: rewrite any clever, dense or over-engineered code into the simplest logic that still works efficiently, remove unnecessary abstractions, and rename unclear variables. Ensure the meaningful lines or small groups have inline comments written in the STUDENT'S OWN VOICE (first person, e.g. \`# i filter out the empty rows here\`) — rewrite any formal, instructional or third-person comments into that voice and add missing ones yourself. Then HUMANISE: make the final code look hand-written by a real developer — natural lowercase conversational comments, no mechanical comment-on-every-line, no decorative separators or banner blocks, no boilerplate docstring templates on trivial functions, no repeated formulaic phrasing, varied comment length, natural blank-line grouping, and short practical variable names. Strip anything that smells machine-generated while keeping the code correct and easy to follow. ${EXPLANATION_REVIEW} Enforce the SIMPLICITY CONTRACT: the final code must be beginner-readable WITHOUT losing logic — never delete validation, edge-case handling or real computation while simplifying; unpack dense one-liners into named steps and replace clever tricks with plain loops and if/else, keeping behaviour identical. Respect the CODE LEVEL in the brief: at the ESSENTIAL (easy) level, rewrite anything a first-year student could not follow (classes, decorators, comprehensions, lambdas, chained methods, advanced library features) into plain beginner code. For notebooks, split any cell longer than about 15 lines into several small cells with one idea each. Return the corrected, final version in the same shape, keeping everything already correct. Preserve COMPLETE actual content in files for every generated file, never blank it. For a structure step preserve empty source modules, tests and notebooks; only README, dependency files and .gitignore receive setup contents. Do not generate implementation code during setup review. For other steps files must contain the complete updated files, not fragments. Keep terminal commands separate.`
        : `You are a strict reviewer of professional project documents. Check the draft for vague or placeholder content, missing owners, dates, dependencies or numbers, unrealistic estimates, and breaks in continuity with the previous sections. Remove any programming code entirely and make every table concrete and specific to this project. MERGE INTO ONE PIECE: the result must contain EXACTLY ONE block holding the whole deliverable as one continuous document — if the draft split it into parts, stages or several blocks, join them in reading order into a single block, delete every 'Part 1 / Part 2 / continued' label and any instruction to create the same file more than once, and merge split tables back into one complete table with all rows together. The block \`title\` is the deliverable's own name with no numbering, and \`file\` is a plain office file name with no section or sheet suffix (e.g. 'Project Charter.docx', 'Risk Register.xlsx'). Keep the document formatted as markdown headings, paragraphs, bullets and pipe tables. ${EXPLANATION_REVIEW}`,

      input: `${brief}\n\n${playbook.buildsCode ? `${selectedLevelInstruction}\n${CODE_ACCURACY_INSTRUCTIONS}\n${continuityAndVerification}\n${isStructure ? `${task}\nSETUP REVIEW: Keep source modules, tests and notebooks empty at this planning step. Do not add finished code while reviewing the structure.\n` : ""}` : ""}CURRENT SECTION ${section.position + 1}: ${section.title}\nObjective: ${section.objective ?? ""}${fileRule}\n\nDRAFT TO REVIEW:\n${JSON.stringify(draft)}`,
      schema: sectionSchema,
    });

    const remap = pathRemapper(existing, targets);
    for (const b of reviewed.blocks ?? []) if (b.file) b.file = remap(b.file);
    const finalFiles = mergeByPath(
      (reviewed.files?.length ? reviewed.files : (draft.files ?? [])).map((f) => ({
        path: remap(f.path),
        content: f.content,
      })),
    );
    if (isStructure) {
      const renamed = renumberNotebooks(finalFiles.map((f) => f.path));
      for (const f of finalFiles) f.path = renamed.get(f.path) ?? f.path;
      if (reviewed.structure) {
        for (const [from, to] of renamed)
          reviewed.structure = reviewed.structure
            .split(from.split("/").pop()!)
            .join(to.split("/").pop()!);
      }
    }
    reviewed.files = finalFiles;
    const { error } = await supabase
      .from("build_sections")
      .update({
        code: joinBlocks(reviewed.blocks),
        blocks: JSON.parse(JSON.stringify(reviewed.blocks ?? [])),
        files: finalFiles,
        language: reviewed.language || (playbook.buildsCode ? "python" : "markdown"),
        explanation: (reviewed.blocks ?? []).flatMap((b) => b.explanation ?? []),
        insights: reviewed.insights,
        business_connection: reviewed.business_connection,
        structure: isStructure ? reviewed.structure : null,
        walkthrough: reviewed.walkthrough ? JSON.parse(JSON.stringify(reviewed.walkthrough)) : null,
        fix_notes: null,
        status: "generated",
      })
      .eq("id", section.id);
    if (error) throw new Error("The generated section could not be saved.");

    if (playbook.buildsCode) await syncProjectWorkspace(supabase, section.project_id);
    return reviewed;
  });

export const fixSectionError = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        sectionId: z.string().uuid(),
        errorText: z.string().trim().min(3).max(5000),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { section, brief, playbook } = await loadContext(supabase as never, data.sectionId);

    const previousRounds = fixRounds((section as Record<string, any>)["fix_notes"] ?? null);

    const currentBlocks = Array.isArray((section as Record<string, any>)["blocks"])
      ? ((section as Record<string, any>)["blocks"] as CodeBlock[])
      : [];

    // Later fixes start from the code as earlier fixes left it.
    const partsNow = partsWithFixes(currentBlocks, previousRounds);

    const partsList = partsNow
      .map((b, i) => `Part ${i + 1}: ${b.title}${b.file ? ` (${b.file})` : ""}\n${b.code ?? ""}`)
      .join("\n\n");

    const partFiles = currentBlocks.map((b) => (b.file ?? "").split(" — ")[0]?.trim() ?? "");
    const savedFiles = playbook.buildsCode
      ? `\n\n${savedCodeContext(await loadSavedFiles(supabase, section.project_id), partFiles)}`
      : "";

    const fixed = await generateJson<{
      language: string;
      diagnosis: string;
      error_explained: string;
      fixed_blocks: {
        part_number: number;
        title: string;
        code: string;
        explanation: string[];
        file: string;
        action: string;
      }[];
      changes: {
        file: string;
        part: string;
        what_changed: string;
        why: string;
        removed: string[];
        added: string[];
      }[];
    }>({
      usage: { userId: context.userId, projectId: section.project_id, feature: "section_fix" },
      effort: playbook.buildsCode ? "medium" : "low",
      name: "section_fix",
      instructions: playbook.buildsCode
        ? `${CODE_CHECK_INSTRUCTIONS} ` +
          "The student hit an error running this section's code. NEVER rewrite or replace the whole section: the original parts stay exactly as they are. Instead, identify ONLY the parts that actually caused the problem and return a corrected copy of each one in `fixed_blocks`, one entry per affected part, with `part_number` = that part's original number (1-based) and `title` = its original title. If more than one part is affected, return one entry per affected part. Do not include parts you did not change. Each fixed part must contain the COMPLETE corrected code for that part (not a diff), with `file` and `action` copied from the original part, plus `explanation` = 1-2 short bullets naming the exact line, name or value that changed and what it does now. Before returning, mentally run the corrected code and check logic, variable order, imports and continuity with the other parts. MARK THE FIX IN THE CODE: put a short inline comment on (or directly above) each changed or added line, in the language's comment syntax, starting with `FIX:` and written in the student's own first-person voice — e.g. `# FIX: i convert this to int so the comparison works`. Where a line was deleted, leave a one-line comment in its place such as `# FIX: removed <old line> because it crashed`. Keep the existing teaching comments; do not mark unchanged lines. ALSO fill: `error_explained` = 1-2 plain sentences explaining the error message in student language; `diagnosis` = 1-2 plain sentences on the root cause; and `changes` with one entry per edit: `file` = the exact file the student must edit (always fill it); `part` = the part title or function you touched; `what_changed`; `why`; `removed` = the EXACT old lines you deleted or replaced (one per array item, no leading - sign, empty when you only added); `added` = the EXACT new lines including their `FIX:` comments (no leading + sign, empty when you only deleted). Never leave `changes` empty when you edited anything."
        : "The student reported a problem with this deliverable. NEVER rewrite the whole deliverable: the original parts stay as they are. Identify ONLY the parts that were wrong and return a corrected copy of each in `fixed_blocks`, with `part_number` = the original part number (1-based), the original `title`, the COMPLETE corrected content in `code` (markdown tables where relevant), `file` and `action` copied from the original part, and `explanation` = 1-2 short bullets naming exactly what changed. Write no programming code. Mark edits inside the content with short `(Updated: ...)` and `(Removed: ...)` notes. ALSO fill `error_explained` (1-2 plain sentences restating the reported problem), `diagnosis` (1-2 plain sentences on what was wrong) and `changes` with one entry per edit: `file` = the document/sheet to update (always fill it); `part`; `what_changed`; `why`; `removed` = exact old lines/rows removed (empty if none); `added` = exact new lines/rows (empty if none). Never leave `changes` empty when you edited anything.",
      input: `${brief}\n\nCURRENT SECTION ${section.position + 1}: ${section.title}\n\nEXISTING PARTS (do not rewrite these — only return corrected copies of the broken ones):\n${partsList || section.code || ""}${savedFiles}\n\nPREVIOUS FIX ROUNDS ALREADY APPLIED: ${previousRounds.length}\n\nPROBLEM REPORTED BY THE STUDENT:\n${data.errorText}`,
      schema: fixSchema,
    });

    // Tie each fix to its original part, so Build and Code editor change the same place.
    const fixedBlocks = (fixed.fixed_blocks ?? []).map((block) => {
      const index = fixedPartIndex(currentBlocks, block);
      const part = currentBlocks[index];
      return part
        ? {
            ...block,
            part_number: index + 1,
            title: part.title || block.title,
            file: part.file || block.file,
            action: part.action || block.action,
          }
        : block;
    });

    const round = {
      round: previousRounds.length + 1,
      reported: data.errorText,
      at: new Date().toISOString(),
      language: fixed.language || (playbook.buildsCode ? "python" : "markdown"),
      diagnosis: fixed.diagnosis ?? "",
      error_explained: fixed.error_explained ?? "",
      fixed_blocks: fixedBlocks,
      changes: fixed.changes ?? [],
    };

    const { error } = await supabase
      .from("build_sections")
      .update({
        // The original code is intentionally left untouched — each fix is
        // appended as a new round below it.
        fix_notes: JSON.parse(JSON.stringify({ rounds: [...previousRounds, round] })),
      })
      .eq("id", section.id);
    if (error) throw new Error("The fix could not be saved.");

    if (!playbook.buildsCode) return { ...fixed, notPlaced: [] as string[] };
    await syncProjectWorkspace(supabase, section.project_id);
    const notPlaced = await placeFixes(supabase, section.project_id, [
      ...stepFixes(partsNow, [{ fixed_blocks: fixedBlocks }]).map(({ index, before, after }) => ({
        file: partsNow[index]!.file || fixedBlocks.find((b) => b.part_number === index + 1)!.file,
        action: partsNow[index]!.action,
        before,
        after,
      })),
      // No matching part, so there is no old code to replace.
      ...fixedBlocks
        .filter((block) => block.code?.trim() && fixedPartIndex(currentBlocks, block) < 0)
        .map((block) => ({
          file: block.file,
          action: block.action,
          before: "",
          after: block.code,
        })),
    ]);
    if (notPlaced.length) {
      // Say so on the fix itself, so it is never mistaken for one that is already in the file.
      const { error: noteError } = await supabase
        .from("build_sections")
        .update({
          fix_notes: JSON.parse(
            JSON.stringify({ rounds: [...previousRounds, { ...round, not_placed: notPlaced }] }),
          ),
        })
        .eq("id", section.id);
      if (noteError) console.error("fix note could not be saved", noteError);
    }
    return { ...fixed, notPlaced };
  });
