-- 1. Admins cannot redeem credit codes they created -------------------------
CREATE OR REPLACE FUNCTION public.protect_referral_code_creator()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $fn$
BEGIN
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.created_by := auth.uid();
  ELSIF NEW.created_by IS DISTINCT FROM OLD.created_by THEN
    RAISE EXCEPTION 'The creator of a code cannot be changed.';
  END IF;
  RETURN NEW;
END; $fn$;

DROP TRIGGER IF EXISTS t_referral_codes_creator ON public.referral_codes;
CREATE TRIGGER t_referral_codes_creator BEFORE INSERT OR UPDATE ON public.referral_codes
  FOR EACH ROW EXECUTE FUNCTION public.protect_referral_code_creator();

CREATE OR REPLACE FUNCTION private.redeem_referral_code(_code text)
 RETURNS numeric
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _row public.referral_codes%ROWTYPE;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not signed in'; END IF;

  SELECT * INTO _row FROM public.referral_codes
   WHERE code = upper(btrim(_code)) FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'That code does not exist.'; END IF;
  IF _row.created_by = _uid THEN RAISE EXCEPTION 'You cannot redeem a code you created.'; END IF;
  IF NOT _row.is_active THEN RAISE EXCEPTION 'That code is no longer active.'; END IF;
  IF _row.expires_at IS NOT NULL AND _row.expires_at < now() THEN RAISE EXCEPTION 'That code has expired.'; END IF;
  IF _row.max_redemptions IS NOT NULL AND _row.redemption_count >= _row.max_redemptions THEN
    RAISE EXCEPTION 'That code has reached its limit.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.code_redemptions WHERE code_id = _row.id AND user_id = _uid) THEN
    RAISE EXCEPTION 'You have already used that code.';
  END IF;

  INSERT INTO public.code_redemptions (code_id, user_id, credits) VALUES (_row.id, _uid, _row.credits);
  UPDATE public.referral_codes SET redemption_count = redemption_count + 1 WHERE id = _row.id;

  PERFORM public.ensure_credit_balance(_uid);
  UPDATE public.credit_balances
     SET balance = balance + _row.credits, lifetime_granted = lifetime_granted + _row.credits
   WHERE user_id = _uid;

  INSERT INTO public.credit_transactions (user_id, delta, kind, reason, ref_id)
  VALUES (_uid, _row.credits, 'redeem', 'Code ' || _row.code, _row.id);

  RETURN _row.credits;
END;
$function$;

-- 2. Price reductions need a second admin ----------------------------------
CREATE TABLE public.subscription_plan_price_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id text NOT NULL CHECK (plan_id IN ('starter','student','professional')),
  inr_price_minor integer NOT NULL CHECK (inr_price_minor BETWEEN 100 AND 10000000),
  usd_price_minor integer NOT NULL CHECK (usd_price_minor BETWEEN 100 AND 10000000),
  requested_by uuid NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  decided_by uuid,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT price_request_needs_second_admin
    CHECK (status <> 'approved' OR (decided_by IS NOT NULL AND decided_by <> requested_by))
);
CREATE UNIQUE INDEX subscription_plan_price_requests_one_pending
  ON public.subscription_plan_price_requests (plan_id) WHERE status = 'pending';
REVOKE ALL ON public.subscription_plan_price_requests FROM anon, authenticated;
GRANT ALL ON public.subscription_plan_price_requests TO service_role;
ALTER TABLE public.subscription_plan_price_requests ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.approve_subscription_price_request(_id uuid, _approver uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE _req public.subscription_plan_price_requests%ROWTYPE;
BEGIN
  SELECT * INTO _req FROM public.subscription_plan_price_requests
   WHERE id = _id AND status = 'pending' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'price_request_not_pending'; END IF;
  IF _req.requested_by = _approver THEN RAISE EXCEPTION 'price_request_self_approval'; END IF;
  IF NOT public.has_role(_approver, 'admin') THEN RAISE EXCEPTION 'price_request_forbidden'; END IF;

  UPDATE public.subscription_plan_price_requests
     SET status = 'approved', decided_by = _approver, decided_at = now()
   WHERE id = _id;
  INSERT INTO public.subscription_plan_prices (plan_id, inr_price_minor, usd_price_minor, updated_at)
  VALUES (_req.plan_id, _req.inr_price_minor, _req.usd_price_minor, now())
  ON CONFLICT (plan_id) DO UPDATE
    SET inr_price_minor = EXCLUDED.inr_price_minor,
        usd_price_minor = EXCLUDED.usd_price_minor,
        updated_at = now();
END; $fn$;
REVOKE ALL ON FUNCTION public.approve_subscription_price_request(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.approve_subscription_price_request(uuid, uuid) TO service_role;

-- 3. Completed projects are read-only until reopened within the limit -------
CREATE OR REPLACE FUNCTION public.enforce_project_limit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _limit integer; _count integer;
BEGIN
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
      RAISE EXCEPTION 'project owner cannot be changed';
    END IF;
    IF public.has_role(NEW.user_id, 'admin') THEN RETURN NEW; END IF;
    IF OLD.status = 'completed' AND NEW.status = 'completed' THEN
      RAISE EXCEPTION 'project_read_only: this project is completed. Reopen it to make changes.';
    END IF;
    -- Only reopening a completed project counts against the limit.
    IF OLD.status <> 'completed' THEN RETURN NEW; END IF;
  END IF;
  IF public.has_role(NEW.user_id, 'admin') THEN RETURN NEW; END IF;
  _limit := public.plan_project_limit(public.current_plan(NEW.user_id));
  SELECT count(*) INTO _count FROM public.projects
    WHERE user_id = NEW.user_id AND status <> 'completed' AND id <> NEW.id;
  IF _count >= _limit THEN
    RAISE EXCEPTION 'project_limit_reached: your plan allows % active project(s)', _limit;
  END IF;
  RETURN NEW;
END; $function$;

DROP TRIGGER IF EXISTS enforce_project_limit_on_reopen ON public.projects;
CREATE TRIGGER enforce_project_limit_on_reopen BEFORE UPDATE ON public.projects
  FOR EACH ROW EXECUTE FUNCTION public.enforce_project_limit();

CREATE OR REPLACE FUNCTION public.block_completed_project_writes()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE _locked boolean;
BEGIN
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  SELECT EXISTS (
    SELECT 1 FROM public.projects p
     WHERE p.status = 'completed'
       AND (p.id = NEW.project_id OR (TG_OP = 'UPDATE' AND p.id = OLD.project_id))
       AND NOT public.has_role(p.user_id, 'admin')
  ) INTO _locked;
  IF _locked THEN
    RAISE EXCEPTION 'project_read_only: this project is completed. Reopen it to make changes.';
  END IF;
  RETURN NEW;
END; $fn$;
REVOKE ALL ON FUNCTION public.block_completed_project_writes() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.protect_referral_code_creator() FROM PUBLIC, anon, authenticated;

DO $do$
DECLARE _t text;
BEGIN
  FOREACH _t IN ARRAY ARRAY[
    'ai_messages','budget_lines','build_sections','document_sections','documents','experiments',
    'mentor_threads','project_workspace_entries','raci_assignments','requirements','research_notes',
    'research_sources','risks','schedule_tasks','stakeholders','status_reports','tasks','test_cases','wbs_items'
  ] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS t_completed_project_read_only ON public.%I', _t);
    EXECUTE format('CREATE TRIGGER t_completed_project_read_only BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.block_completed_project_writes()', _t);
  END LOOP;
END $do$;

NOTIFY pgrst, 'reload schema';