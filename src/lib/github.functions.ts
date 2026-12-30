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
    .select("name,description")
    .eq("id", projectId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!data) throw new Error("Only the project owner can publish it.");
  return data;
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

async function publishPlan(supabase: Db, projectId: string, excluded: string[]) {
  const plan = planPublish(await projectEntries(supabase, projectId), excluded);
  if (!plan.files.some((file) => file.content.trim())) {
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
    await ownedProject(supabase, data.projectId, userId);
    await publishPlan(supabase, data.projectId, data.choices.excluded);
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
    await ownedProject(supabase, projectId, userId);
    const plan = await publishPlan(supabase, projectId, choices.excluded);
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
