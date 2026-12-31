-- A fingerprint of each file as it was last pushed, so the build page can list
-- what changed since. Holds no file content. Written by the server only, like the rest of the table.
ALTER TABLE public.project_github_repos ADD COLUMN IF NOT EXISTS pushed_files jsonb;
