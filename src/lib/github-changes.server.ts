/** Works out which files changed since the last push. */

import { createHash } from "node:crypto";

import type { PublishFile } from "@/lib/github-publish";
import { README } from "@/lib/repo-files";

export interface FileChange {
  path: string;
  change: "new" | "changed";
}

export interface LastPush {
  publishedAt: string;
  /** Fingerprints by path. Null for pushes made before they were recorded. */
  files: Record<string, string> | null;
}

const fingerprint = (content: string) => createHash("sha256").update(content).digest("base64url");

export const fingerprints = (files: PublishFile[]) =>
  Object.fromEntries(files.map(({ path, content }) => [path, fingerprint(content)]));

export function changedFiles(
  files: PublishFile[],
  last: LastPush | null,
  /** When each workspace file was last saved. */
  savedAt: Map<string, string>,
): FileChange[] {
  return files.flatMap(({ path, content }): FileChange[] => {
    if (!last) return [{ path, change: "new" }];
    if (last.files) {
      const before = last.files[path];
      if (before === undefined) return [{ path, change: "new" }];
      return before === fingerprint(content) ? [] : [{ path, change: "changed" }];
    }
    // Without fingerprints the dates decide. The README is written fresh for every push.
    const saved = savedAt.get(path);
    const newer = saved !== undefined && Date.parse(saved) > Date.parse(last.publishedAt);
    return newer || path === README ? [{ path, change: "changed" }] : [];
  });
}
