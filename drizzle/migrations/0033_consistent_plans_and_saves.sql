-- 1. Which payment mode the site runs in, so the project limit counts the same plans the app shows.
CREATE TABLE IF NOT EXISTS public.payment_mode (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  environment text NOT NULL CHECK (environment IN ('sandbox','live')),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.payment_mode ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payment_mode FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.payment_mode TO service_role;

-- 2. Same rule as planInUse() in src/lib/payment-rules.ts. Until the server has recorded
-- the payment mode, plans from both modes count, as they did before.
CREATE OR REPLACE FUNCTION public.current_plan(_user_id uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((
    SELECT s.plan FROM public.subscriptions s
    WHERE s.user_id = _user_id AND s.current_period_end > now()
      AND s.environment = COALESCE((SELECT m.environment FROM public.payment_mode m), s.environment)
      AND (
        (s.payment_provider = 'razorpay' AND s.provider_subscription_id IS NOT NULL AND s.status IN ('active','past_due','canceled','completed','expired'))
        OR (s.payment_provider = 'razorpay_one_time' AND s.provider_subscription_id IS NULL AND s.status = 'active')
        OR (s.payment_provider = 'legacy' AND s.status IN ('active','trialing','past_due','canceled'))
      )
    ORDER BY CASE s.plan WHEN 'professional' THEN 3 WHEN 'student' THEN 2 WHEN 'starter' THEN 1 ELSE 0 END DESC
    LIMIT 1
  ), 'free');
$$;
REVOKE ALL ON FUNCTION public.current_plan(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.current_plan(uuid) TO service_role;

-- 3. Same allowances as projectLimit in src/lib/plans.ts.
CREATE OR REPLACE FUNCTION public.plan_project_limit(_plan text)
RETURNS integer LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE _plan
    WHEN 'starter' THEN 2
    WHEN 'student' THEN 3
    WHEN 'professional' THEN 15
    ELSE 1
  END;
$$;

-- 4. Building a step no longer marks a file the student edited as changed when its content
-- stayed the same, so their next save is not refused.
CREATE OR REPLACE FUNCTION public.merge_project_workspace(_project_id uuid, _entries jsonb)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.projects WHERE id = _project_id AND user_id = auth.uid()) THEN
    RAISE EXCEPTION 'Only the project owner can populate the workspace';
  END IF;
  INSERT INTO public.project_workspace_entries (project_id, path, name, type, content, generated_content)
  SELECT _project_id, entry->>'path', entry->>'name', entry->>'type', COALESCE(entry->>'content',''), COALESCE(entry->>'content','')
  FROM jsonb_array_elements(_entries) entry
  ON CONFLICT (project_id, path) DO UPDATE SET
    generated_content = EXCLUDED.generated_content,
    content = CASE WHEN project_workspace_entries.edited THEN project_workspace_entries.content ELSE EXCLUDED.content END,
    revision = project_workspace_entries.revision + CASE WHEN project_workspace_entries.edited THEN 0 ELSE 1 END,
    updated_at = CASE WHEN project_workspace_entries.edited THEN project_workspace_entries.updated_at ELSE now() END
  WHERE project_workspace_entries.generated_content IS DISTINCT FROM EXCLUDED.generated_content;
END;
$$;
REVOKE ALL ON FUNCTION public.merge_project_workspace(uuid, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.merge_project_workspace(uuid, jsonb) TO authenticated;
NOTIFY pgrst, 'reload schema';
