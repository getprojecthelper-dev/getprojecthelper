import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";
import { includesCode, replaceCode } from "@/lib/fix-history";
import { collectWorkspace, isTerminalBlock, workspaceFilePath, type WorkspaceSection } from "@/lib/project-workspace";

export async function syncProjectWorkspace(supabase: SupabaseClient<Database>, projectId: string) {
  const { data, error } = await supabase.from("build_sections").select("position,structure,files,blocks,fix_notes").eq("project_id", projectId).order("position");
  if (error) throw new Error("Couldn't read generated project files.");
  const entries = collectWorkspace((data ?? []) as unknown as WorkspaceSection[]);
  if (entries.length) {
    const { error: saveError } = await supabase.rpc("merge_project_workspace", { _project_id: projectId, _entries: JSON.parse(JSON.stringify(entries)) as Json });
    if (saveError) throw new Error("Couldn't save the generated workspace. Please retry.");
    const { data: stored } = await supabase.from("project_workspace_entries").select("path,edited").eq("project_id", projectId);
    const paths = new Set(entries.map((entry) => entry.path));
    const obsolete = (stored ?? []).filter((entry) => !entry.edited && !paths.has(entry.path)).map((entry) => entry.path);
    if (obsolete.length) {
      const { error: cleanupError } = await supabase.from("project_workspace_entries").delete().eq("project_id", projectId).eq("edited", false).in("path", obsolete);
      if (cleanupError) throw new Error("Couldn't refresh the workspace file list.");
    }
  }
  return entries;
}

type Db = SupabaseClient<Database>;

/**
 * The one way a file's content is saved, for Code editor, AI Mentor and fixes alike. It only
 * saves over the revision the change was based on, and returns null when the file is newer.
 */
export async function saveFileContent(supabase: Db, projectId: string, file: { path: string; content: string; revision: number }) {
  const { data, error } = await supabase
    .from("project_workspace_entries")
    .update({ content: file.content, edited: true, revision: file.revision + 1, updated_at: new Date().toISOString() })
    .eq("project_id", projectId)
    .eq("path", file.path)
    .eq("type", "file")
    .eq("revision", file.revision)
    .select()
    .maybeSingle();
  if (error) throw new Error("Couldn't save this file. Your edits are still open.");
  return data;
}

/**
 * Generated files already include their fixes; files the student or AI Mentor edited keep
 * their own content, so the fix is placed into it here. Returns the files it could not fix.
 */
export async function placeFixes(
  supabase: Db,
  projectId: string,
  fixes: { file: string; action?: string | undefined; before: string; after: string }[],
): Promise<string[]> {
  const [{ data: sections }, { data: entries, error }] = await Promise.all([
    supabase.from("build_sections").select("position,structure").eq("project_id", projectId),
    supabase.from("project_workspace_entries").select("path,type,content,revision,edited").eq("project_id", projectId),
  ]);
  if (error) throw new Error("Couldn't read your project files. Please try again.");
  const files = new Map((entries ?? []).filter((entry) => entry.type === "file").map((entry) => [entry.path, { ...entry, next: entry.content }]));
  const missed = new Set<string>();
  for (const fix of fixes) {
    if (!fix.file || isTerminalBlock({ file: fix.file, action: fix.action ?? "" })) continue;
    const path = workspaceFilePath(fix.file, (sections ?? []) as WorkspaceSection[]);
    const file = files.get(path);
    if (file && includesCode(path, file.next, fix.after)) continue;
    const next = file?.edited ? replaceCode(path, file.next, fix.before, fix.after) : null;
    if (file && next !== null) file.next = next;
    else missed.add(path);
  }
  for (const file of files.values()) {
    if (file.next === file.content) continue;
    const saved = await saveFileContent(supabase, projectId, { path: file.path, content: file.next, revision: file.revision });
    if (!saved) missed.add(file.path);
  }
  return [...missed];
}
