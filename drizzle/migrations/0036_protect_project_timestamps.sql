-- Signed-in people cannot choose a project's created or last-updated dates.
-- Server work without a signed-in user keeps its own values.
CREATE OR REPLACE FUNCTION public.protect_project_timestamps()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.created_at := now();
    NEW.updated_at := now();
  ELSE
    NEW.created_at := OLD.created_at;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.protect_project_timestamps() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS t_projects_timestamps ON public.projects;
CREATE TRIGGER t_projects_timestamps BEFORE INSERT OR UPDATE ON public.projects
  FOR EACH ROW EXECUTE FUNCTION public.protect_project_timestamps();