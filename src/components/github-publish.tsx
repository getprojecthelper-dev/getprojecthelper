import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ExternalLink, Github, Loader2 } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { getGithubPublish, startGithubPublish } from "@/lib/github.functions";

const CHOICES = [
  { isPrivate: false, label: "Public", note: "Anyone can see it. Good for a portfolio." },
  {
    isPrivate: true,
    label: "Private",
    note: "Only you can see it. GitHub will ask for access to your private repositories.",
  },
];

/** Hidden until GitHub publishing is set up for the site. */
export function GithubPublish({
  projectId,
  hasFiles,
  unsaved,
}: {
  projectId: string;
  hasFiles: boolean;
  unsaved: boolean;
}) {
  const load = useServerFn(getGithubPublish);
  const start = useServerFn(startGithubPublish);
  const [open, setOpen] = useState(false);
  const [isPrivate, setIsPrivate] = useState(false);
  const { data } = useQuery({
    queryKey: ["github-publish", projectId],
    queryFn: () => load({ data: { projectId } }),
  });
  const publish = useMutation({
    mutationFn: () => start({ data: { projectId, isPrivate } }),
    onSuccess: ({ url }) => window.location.assign(url),
  });

  if (!data?.available) return null;
  const { repo } = data;

  return (
    <>
      <Button
        size="sm"
        variant="outline"
        aria-label={repo ? "Update on GitHub" : "Publish to GitHub"}
        title={repo ? "Update on GitHub" : "Publish to GitHub"}
        disabled={!hasFiles}
        onClick={() => {
          publish.reset();
          setOpen(true);
        }}
      >
        <Github className="h-4 w-4" />
        <span className="hidden sm:inline">GitHub</span>
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="workspace-home-surface">
          <DialogHeader>
            <DialogTitle>
              {repo ? "Update your GitHub repository" : "Publish to GitHub"}
            </DialogTitle>
            <DialogDescription>
              {repo
                ? "Your latest saved files are added as a new commit. If you changed the same file on GitHub, this version replaces it. Files you only added on GitHub are kept."
                : "This creates a new repository in your GitHub account and adds your saved project files."}
            </DialogDescription>
          </DialogHeader>

          {repo ? (
            <a
              href={repo.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-w-0 items-center gap-2 rounded-lg border border-border p-3 text-sm font-medium hover:bg-muted/50"
            >
              <Github className="h-4 w-4 shrink-0" />
              <span className="min-w-0 flex-1 truncate">{repo.name}</span>
              <span className="text-xs text-muted-foreground">
                {repo.isPrivate ? "Private" : "Public"}
              </span>
              <ExternalLink className="h-4 w-4 shrink-0" />
            </a>
          ) : (
            <fieldset className="grid gap-2">
              <legend className="mb-2 text-sm font-medium">Who can see it?</legend>
              {CHOICES.map((choice) => (
                <label
                  key={choice.label}
                  className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5"
                >
                  <input
                    type="radio"
                    name="github-visibility"
                    className="mt-1 accent-primary"
                    checked={isPrivate === choice.isPrivate}
                    onChange={() => setIsPrivate(choice.isPrivate)}
                  />
                  <span>
                    <span className="block font-medium">{choice.label}</span>
                    <span className="text-muted-foreground">{choice.note}</span>
                  </span>
                </label>
              ))}
            </fieldset>
          )}

          <p className="text-sm text-muted-foreground">
            You&apos;ll sign in on GitHub. We use that access once and never store it.
          </p>
          {unsaved || publish.error ? (
            <p role="alert" className="text-sm text-destructive">
              {unsaved
                ? "Save your open files first, so they are included."
                : publish.error?.message}
            </p>
          ) : null}

          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={unsaved || publish.isPending || publish.isSuccess}
              onClick={() => publish.mutate()}
            >
              {publish.isPending || publish.isSuccess ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Github className="h-4 w-4" />
              )}
              Continue with GitHub
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
