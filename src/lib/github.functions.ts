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
import {
  changedFiles,
  fingerprints,
  type FileChange,
  type LastPush,
} from "@/lib/github-changes.server";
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

export interface GithubProjectChanges {
  /** The project's own name and description, for a first push. */
  name: string;
  description: string;
  changes: FileChange[];
  /** Files with a key or password in them, which can't be pushed. */
  secrets: string[];
  /** How many files still have no code. */
  unbuilt: number;
  /** Left out for the two reasons above. */
  excluded: string[];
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

/** What GitHub got last time, or null before the first finished push. */
async function lastPush(supabase: Db, projectId: string): Promise<LastPush | null> {
  const { data } = await savedRepo(supabase, projectId);
  if (!data?.published_at) return null;
  // Asked for separately: publishing must keep working until this column is added.
  const { data: pushed } = await supabase
    .from("project_github_repos")
    .select("pushed_files")
    .eq("project_id", projectId)
    .maybeSingle();
  return {
    publishedAt: data.published_at,
    files: (pushed?.pushed_files as Record<string, string> | null | undefined) ?? null,
  };
}

async function projectEntries(supabase: Db, projectId: string) {
  try {
    await syncProjectWorkspace(supabase, projectId);
  } catch {
    // Completed projects are read-only, so use the files that are already saved.
  }
  const { data, error } = await supabase
    .from("project_workspace_entries")
    .select("path,type,content,updated_at")
    .eq("project_id", projectId)
    .order("path");
  if (error) throw new Error("Couldn't read your project files. Please try again.");
  return data ?? [];
}

/** The files a push would send with these choices, README included. */
async function draftPlan(
  supabase: Db,
  projectId: string,
  userId: string,
  choose: string[] | ((files: PublishListing[], last: LastPush | null) => string[]),
) {
  const project = await ownedProject(supabase, projectId, userId);
  const [entries, details, last] = await Promise.all([
    projectEntries(supabase, projectId),
    projectDetails(supabase, projectId, project),
    lastPush(supabase, projectId),
  ]);
  const excluded = typeof choose === "function" ? choose(listPublishFiles(entries), last) : choose;
  const about: RepoProject = { name: project.name, description: project.description, details };
  const plan = planPublish(entries, about, excluded, new Set(Object.keys(last?.files ?? {})));
  const savedAt = new Map(entries.map((entry) => [entry.path, entry.updated_at]));
  return { ...plan, project, last, excluded, changes: changedFiles(plan.files, last, savedAt) };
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

/** The files that differ from the last push, for the pop-up on the build page. */
export const getGithubChanges = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ projectId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }): Promise<GithubProjectChanges> => {
    const { supabase, userId } = context;
    let secrets: string[] = [];
    let unbuilt: string[] = [];
    const { project, changes, excluded } = await draftPlan(
      supabase,
      data.projectId,
      userId,
      (files, last) => {
        const having = (status: PublishListing["status"]) =>
          files.filter((file) => file.status === status).map((file) => file.path);
        secrets = having("secret");
        // A file that was pushed and is blank now is a change, not an unbuilt file.
        unbuilt = having("empty").filter((path) => last?.files?.[path] === undefined);
        return [...secrets, ...unbuilt];
      },
    );
    return {
      name: project.name,
      description: project.description ?? "",
      changes,
      secrets,
      unbuilt: unbuilt.length,
      excluded,
    };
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

      // A new repository needs every file, and so does the GitHub page, which lists them all.
      const edited = new Set(plan.changes.map((file) => file.path));
      const files =
        choices.changesOnly && !isNew
          ? plan.files.filter((file) => edited.has(file.path))
          : plan.files;
      const { changed } = files.length
        ? await commitFiles(token, repo, files, choices.message)
        : { changed: false };
      await supabaseAdmin
        .from("project_github_repos")
        .update({ published_at: new Date().toISOString() })
        .eq("project_id", projectId);
      // Files left out this time keep their old fingerprint, so they still show as changed.
      const { error: recordError } = await supabaseAdmin
        .from("project_github_repos")
        .update({
          pushed_files: { ...(isNew ? {} : plan.last?.files), ...fingerprints(plan.files) },
        })
        .eq("project_id", projectId);
      if (recordError) console.error("[github] couldn't save what was pushed", recordError.code);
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
