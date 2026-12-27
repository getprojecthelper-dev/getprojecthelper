-- Where each project was published on GitHub. Holds no GitHub access: publishing
-- uses a one-time token that is revoked straight afterwards.
CREATE TABLE IF NOT EXISTS public.project_github_repos (
  project_id uuid PRIMARY KEY REFERENCES public.projects(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  github_repo_id bigint NOT NULL,
  full_name text NOT NULL CHECK (char_length(full_name) BETWEEN 3 AND 200),
  html_url text NOT NULL CHECK (html_url LIKE 'https://github.com/%'),
  is_private boolean NOT NULL,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS project_github_repos_user_id_idx ON public.project_github_repos (user_id);

ALTER TABLE public.project_github_repos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Owners read their GitHub link" ON public.project_github_repos;
CREATE POLICY "Owners read their GitHub link" ON public.project_github_repos
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

-- Written by the server only. Completed projects stay publishable, so this table
-- deliberately has no completed-project lock: it is a link, not project content.
REVOKE ALL ON public.project_github_repos FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.project_github_repos TO authenticated;
GRANT ALL ON public.project_github_repos TO service_role;

DROP TRIGGER IF EXISTS t_project_child_owner ON public.project_github_repos;
CREATE TRIGGER t_project_child_owner BEFORE INSERT OR UPDATE OF project_id, user_id
  ON public.project_github_repos
  FOR EACH ROW EXECUTE FUNCTION public.enforce_project_child_owner();
