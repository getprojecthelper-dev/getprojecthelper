-- Maintenance mode was only a screen in the browser. This makes the database refuse
-- project changes from signed-in non-admin accounts while maintenance is on.
-- Server work without a signed-in user (payments, webhooks) is not affected.
CREATE OR REPLACE FUNCTION public.block_writes_during_maintenance()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NOT NULL
     AND COALESCE((SELECT s.maintenance_enabled FROM public.site_availability s WHERE s.id), false)
     AND NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'site_under_maintenance: changes are paused while the website is under maintenance.'
      USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.block_writes_during_maintenance() FROM PUBLIC, anon, authenticated;

DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT 'projects'::name AS relname
    UNION
    SELECT c.relname FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
     WHERE c.relnamespace = 'public'::regnamespace AND t.tgname = 't_completed_project_read_only'
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS t_maintenance_read_only ON public.%I', r.relname);
    EXECUTE format('CREATE TRIGGER t_maintenance_read_only BEFORE INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.block_writes_during_maintenance()', r.relname);
  END LOOP;
END $$;