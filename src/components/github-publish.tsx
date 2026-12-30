import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Github } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { getGithubPublish } from "@/lib/github.functions";

export function useGithubInfo(projectId: string) {
  const load = useServerFn(getGithubPublish);
  return useQuery({
    queryKey: ["github-publish", projectId],
    queryFn: () => load({ data: { projectId } }),
  });
}

/** Opens the GitHub page for this project. Hidden until GitHub publishing is set up. */
export function GithubPublish({
  projectId,
  hasFiles,
  unsaved,
}: {
  projectId: string;
  hasFiles: boolean;
  unsaved: boolean;
}) {
  const navigate = useNavigate();
  const { data } = useGithubInfo(projectId);
  if (!data?.available) return null;
  const label = data.repo ? "Update on GitHub" : "Push to GitHub";

  return (
    <Button
      size="sm"
      variant="outline"
      aria-label={label}
      title={label}
      disabled={!hasFiles}
      onClick={() => {
        if (unsaved) toast.error("Save your open files first, so they are included.");
        else void navigate({ to: "/github", search: { project: projectId } });
      }}
    >
      <Github className="h-4 w-4" />
      <span className="hidden sm:inline">GitHub</span>
    </Button>
  );
}
