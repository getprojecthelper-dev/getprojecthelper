-- 1. Child rows must belong to a project owned by the same account.
CREATE OR REPLACE FUNCTION public.enforce_project_child_owner()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.projects p WHERE p.id = NEW.project_id AND p.user_id = NEW.user_id) THEN
    RAISE EXCEPTION 'project_not_owned' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.enforce_project_child_owner() FROM PUBLIC, anon, authenticated;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['ai_messages','budget_lines','build_sections','document_sections','documents','experiments','mentor_threads','raci_assignments','requirements','research_notes','research_sources','risks','schedule_tasks','stakeholders','status_reports','tasks','test_cases','wbs_items']
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS t_project_child_owner ON public.%I', t);
    EXECUTE format('CREATE TRIGGER t_project_child_owner BEFORE INSERT OR UPDATE OF project_id, user_id ON public.%I FOR EACH ROW EXECUTE FUNCTION public.enforce_project_child_owner()', t);
  END LOOP;
END $$;

-- 2. Admin dashboards read through the server; remove direct admin reads of private content.
DROP POLICY IF EXISTS "admins read all document sections" ON public.document_sections;
DROP POLICY IF EXISTS "Admins inspect workspace" ON public.project_workspace_entries;
DROP POLICY IF EXISTS "admins read all build sections" ON public.build_sections;
DROP POLICY IF EXISTS "admins read all requirements" ON public.requirements;
DROP POLICY IF EXISTS "admins read all research sources" ON public.research_sources;
DROP POLICY IF EXISTS "admins read balances" ON public.credit_balances;

-- 3. Sign-up date and profile id are fixed.
CREATE OR REPLACE FUNCTION public.protect_profile_identity()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    NEW.id := OLD.id;
    NEW.created_at := OLD.created_at;
  ELSIF auth.role() = 'authenticated' THEN
    NEW.created_at := now();
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS t_profiles_identity ON public.profiles;
CREATE TRIGGER t_profiles_identity BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_identity();

-- 4. AI usage is recorded by the server only.
DROP POLICY IF EXISTS "insert own ai usage" ON public.ai_usage_events;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.ai_usage_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.ai_usage_events TO authenticated;
GRANT ALL ON public.ai_usage_events TO service_role;

-- 5. Signed-out visitors see only homepage listings.
DROP POLICY IF EXISTS "Live listings are public" ON public.premade_listings;
CREATE POLICY "Homepage listings are public" ON public.premade_listings FOR SELECT TO anon
  USING (is_live = true AND show_on_homepage = true);
CREATE POLICY "Live listings for signed-in users" ON public.premade_listings FOR SELECT TO authenticated
  USING (is_live = true);