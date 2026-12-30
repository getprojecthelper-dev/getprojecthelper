import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import type { Database } from "@/integrations/supabase/types";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  listPublishFiles,
  planPublish,
  publishChoicesSchema,
  type PublishListing,
} from "@/lib/github-publish";
import type { ProjectDetails } from "@/lib/readme-details";
import { README, type RepoProject } from "@/lib/repo-files";
import {
  authorizeUrl,
  choicesDigest,
  commitFiles,
  createRepo,
  createState,
  exchangeCode,
  findRepo,
  githubConfigured,
  readState,
  revokeToken,
} from "@/lib/github.server";
import { syncProjectWorkspace } from "@/lib/project-workspace.server";

export interface GithubPublishInfo {
  available: boolean;
  repo: { name: string; url: string; isPrivate: boolean; publishedAt: string | null } | null;
}

export interface GithubProjectFiles {
  name: string;
  description: string;
  files: PublishListing[];
}

export interface GithubPublishResult {
  projectId: string;
  name: string;
  url: string;
  changed: boolean;
  skipped: string[];
}

type Db = SupabaseClient<Database>;

async function ownedProject(supabase: Db, projectId: string, userId: string) {
  const { data } = await supabase
    .from("projects")
    .select("name,description,dataset,tech_stack")
    .eq("id", projectId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!data) throw new Error("Only the project owner can publish it.");
  return data;
}

/** Everything the README says about the project. Private planning data is never read here. */
async function projectDetails(
  supabase: Db,
  projectId: string,
  project: { dataset: unknown; tech_stack: unknown },
): Promise<ProjectDetails> {
  const [steps, requirements, experiments, tests, sources] = await Promise.all([
    supabase
      .from("build_sections")
      .select("title,objective,kind,status,blocks,insights,business_connection")
      .eq("project_id", projectId)
      .order("position"),
    supabase
      .from("requirements")
      .select("code,title,status")
      .eq("project_id", projectId)
      .order("code"),
    supabase
      .from("experiments")
      .select("name,model,metrics,results")
      .eq("project_id", projectId)
      .order("created_at"),
    supabase
      .from("test_cases")
      .select("title,status")
      .eq("project_id", projectId)
      .order("created_at"),
    supabase
      .from("research_sources")
      .select("title,authors,year,url")
      .eq("project_id", projectId)
      .order("created_at"),
  ]);
  if ([steps, requirements, experiments, tests, sources].some(({ error }) => error)) {
    // A README with silent gaps would look finished, so stop instead.
    throw new Error("Couldn't read your project details. Please try again.");
  }
  return {
    techStack: project.tech_stack,
    dataset: project.dataset,
    steps: steps.data ?? [],
    requirements: requirements.data ?? [],
    experiments: experiments.data ?? [],
    tests: tests.data ?? [],
    sources: sources.data ?? [],
  };
}

async function savedRepo(supabase: Db, projectId: string) {
  return supabase
    .from("project_github_repos")
    .select("github_repo_id,full_name,html_url,is_private,published_at")
    .eq("project_id", projectId)
    .maybeSingle();
}

async function projectEntries(supabase: Db, projectId: string) {
  try {
    await syncProjectWorkspace(supabase, projectId);
  } catch {
    // Completed projects are read-only, so use the files that are already saved.
  }
  const { data, error } = await supabase
    .from("project_workspace_entries")
    .select("path,type,content")
    .eq("project_id", projectId)
    .order("path");
  if (error) throw new Error("Couldn't read your project files. Please try again.");
  return data ?? [];
}

/** The files a push would send with these choices, README included. */
async function draftPlan(supabase: Db, projectId: string, userId: string, excluded: string[]) {
  const project = await ownedProject(supabase, projectId, userId);
  const [entries, details] = await Promise.all([
    projectEntries(supabase, projectId),
    projectDetails(supabase, projectId, project),
  ]);
  const about: RepoProject = { name: project.name, description: project.description, details };
  return planPublish(entries, about, excluded);
}

async function publishPlan(supabase: Db, projectId: string, userId: string, excluded: string[]) {
  const plan = await draftPlan(supabase, projectId, userId, excluded);
  if (!plan.finished) {
    throw new Error(
      excluded.length
        ? "Choose at least one finished file to push."
        : "There are no finished files to publish yet. Build a step first.",
    );
  }
  if (plan.secrets.length) {
    throw new Error(
      `Remove the key or password from ${plan.secrets.slice(0, 3).join(", ")} before publishing.`,
    );
  }
  return plan;
}

export const getGithubPublish = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ projectId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }): Promise<GithubPublishInfo> => {
    if (!githubConfigured()) return { available: false, repo: null };
    const { data: repo, error } = await savedRepo(context.supabase, data.projectId);
    // Also covers the time between deploying the code and adding its table.
    if (error) return { available: false, repo: null };
    return {
      available: true,
      repo: repo
        ? {
            name: repo.full_name,
            url: repo.html_url,
            isPrivate: repo.is_private,
            publishedAt: repo.published_at,
          }
        : null,
    };
  });

/** The files and details a student can choose from on the GitHub page. */
export const getGithubFiles = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ projectId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }): Promise<GithubProjectFiles> => {
    const project = await ownedProject(context.supabase, data.projectId, context.userId);
    return {
      name: project.name,
      description: project.description ?? "",
      files: listPublishFiles(await projectEntries(context.supabase, data.projectId)),
    };
  });

/** The exact README a push would send with these choices. */
export const getGithubReadme = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        projectId: z.string().uuid(),
        excluded: publishChoicesSchema.shape.excluded,
      })
      .parse(input),
  )
  .handler(async ({ data, context }): Promise<{ content: string }> => {
    const { supabase, userId } = context;
    const { files } = await draftPlan(supabase, data.projectId, userId, data.excluded);
    return { content: files.find((file) => file.path === README)?.content ?? "" };
  });

/** Checks the files first, so problems show up before the student leaves for GitHub. */
export const startGithubPublish = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        projectId: z.string().uuid(),
        isPrivate: z.boolean(),
        choices: publishChoicesSchema,
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await publishPlan(supabase, data.projectId, userId, data.choices.excluded);
    const { data: repo, error } = await savedRepo(supabase, data.projectId);
    if (error) throw new Error("GitHub publishing isn't available right now.");
    const isPrivate = repo?.is_private ?? data.isPrivate;
    const state = createState({
      userId,
      projectId: data.projectId,
      isPrivate,
      choices: choicesDigest(data.choices),
    });
    return { url: authorizeUrl(state, isPrivate) };
  });

export const finishGithubPublish = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        code: z.string().min(1).max(200),
        state: z.string().min(1).max(2000),
        choices: publishChoicesSchema,
      })
      .parse(input),
  )
  .handler(async ({ data, context }): Promise<GithubPublishResult> => {
    const { supabase, userId } = context;
    const { choices } = data;
    const { projectId, isPrivate, choices: agreed } = readState(data.state, userId);
    // Never push a different set of files from the one the student confirmed.
    if (agreed !== choicesDigest(choices)) {
      throw new Error("Your choices changed while you were on GitHub. Start again.");
    }
    const plan = await publishPlan(supabase, projectId, userId, choices.excluded);
    const { data: saved, error } = await savedRepo(supabase, projectId);
    if (error) throw new Error("GitHub publishing isn't available right now.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const token = await exchangeCode(data.code, isPrivate);
    try {
      let repo = saved ? await findRepo(token, saved.github_repo_id) : null;
      const isNew = !repo;
      repo ??= await createRepo(token, choices.name, choices.description, isPrivate);

      const record = {
        project_id: projectId,
        user_id: userId,
        github_repo_id: repo.id,
        full_name: repo.full_name,
        html_url: repo.html_url,
        is_private: repo.private,
        published_at: isNew ? null : (saved?.published_at ?? null),
        updated_at: new Date().toISOString(),
      };
      // Saved before the files go up, so a retry reuses this repository.
      const { error: linkError } = await supabaseAdmin.from("project_github_repos").upsert(record);
      if (linkError) console.error("[github] couldn't save the repository link", linkError.code);

      const { changed } = await commitFiles(token, repo, plan.files, choices.message);
      await supabaseAdmin
        .from("project_github_repos")
        .update({ published_at: new Date().toISOString() })
        .eq("project_id", projectId);
      return {
        projectId,
        name: repo.full_name,
        url: repo.html_url,
        changed,
        skipped: plan.skipped,
      };
    } finally {
      await revokeToken(token);
    }
  });
