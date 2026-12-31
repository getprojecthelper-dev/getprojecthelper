import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Github, Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { GithubCommitDialog } from "@/components/github-commit-dialog";
import { Button } from "@/components/ui/button";
import { getGithubPublish } from "@/lib/github.functions";

export function useGithubInfo(projectId: string) {
  const load = useServerFn(getGithubPublish);
  return useQuery({
    queryKey: ["github-publish", projectId],
    queryFn: () => load({ data: { projectId } }),
  });
}

/** Opens the commit pop-up over the build page. Hidden until GitHub publishing is set up. */
export function GithubPublish({
  projectId,
  hasFiles,
  saveAll,
}: {
  projectId: string;
  hasFiles: boolean;
  saveAll: () => Promise<void>;
}) {
  const { data } = useGithubInfo(projectId);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  if (!data?.available) return null;
  const label = data.repo ? "Commit changes to GitHub" : "Push to GitHub";

  return (
    <>
      <Button
        size="sm"
        variant="outline"
        aria-label={label}
        title={label}
        disabled={!hasFiles || saving}
        onClick={async () => {
          setSaving(true);
          try {
            await saveAll();
            setOpen(true);
          } catch (error) {
            toast.error(error instanceof Error ? error.message : "Couldn't save your open files.");
          } finally {
            setSaving(false);
          }
        }}
      >
        {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Github className="h-4 w-4" />}
        <span className="hidden sm:inline">GitHub</span>
      </Button>
      <GithubCommitDialog
        projectId={projectId}
        repo={data.repo}
        open={open}
        onOpenChange={setOpen}
      />
    </>
  );
}
