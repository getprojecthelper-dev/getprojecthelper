ALTER TABLE public.subscriptions ADD COLUMN IF NOT EXISTS provider_checked_at timestamptz;
CREATE TABLE public.razorpay_subscription_checkouts(user_id uuid NOT NULL,environment text NOT NULL CHECK(environment IN ('sandbox','live')),lease_until timestamptz NOT NULL,PRIMARY KEY(user_id,environment));
GRANT ALL ON public.razorpay_subscription_checkouts TO service_role;
ALTER TABLE public.razorpay_subscription_checkouts ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION public.acquire_razorpay_checkout(_user_id uuid,_environment text,_lease_until timestamptz) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 INSERT INTO public.razorpay_subscription_checkouts VALUES(_user_id,_environment,_lease_until) ON CONFLICT(user_id,environment) DO UPDATE SET lease_until=EXCLUDED.lease_until WHERE razorpay_subscription_checkouts.lease_until < now();
 RETURN FOUND;
END; $$;
REVOKE ALL ON FUNCTION public.acquire_razorpay_checkout(uuid,text,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.acquire_razorpay_checkout(uuid,text,timestamptz) TO service_role;
CREATE OR REPLACE FUNCTION public.sync_razorpay_subscription_v2(_id text,_provider_plan text,_status text,_start timestamptz,_end timestamptz,_paid_count integer,_credits numeric,_checked_at timestamptz) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.subscriptions%ROWTYPE; p public.razorpay_plans%ROWTYPE; mapped_status text;
BEGIN
 SELECT * INTO s FROM public.subscriptions WHERE provider_subscription_id=_id AND payment_provider='razorpay' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unknown subscription'; END IF;
 SELECT * INTO p FROM public.razorpay_plans WHERE id=_provider_plan AND environment=s.environment;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unknown subscription plan'; END IF;
 IF _paid_count < s.paid_count OR _checked_at < s.provider_checked_at THEN RETURN; END IF;
 IF _credits < 0 OR _credits > 10000000 THEN RAISE EXCEPTION 'Invalid allowance'; END IF;
 mapped_status := CASE _status WHEN 'pending' THEN 'past_due' WHEN 'cancelled' THEN 'canceled' ELSE _status END;
 UPDATE public.subscriptions SET provider_plan_id=p.id,plan=p.tier,status=mapped_status,amount_cents=p.amount_minor,currency=p.currency,current_period_start=_start,current_period_end=COALESCE(_end,s.current_period_end),paid_count=_paid_count,provider_checked_at=_checked_at WHERE id=s.id;
 IF _status IN ('active','pending') AND _paid_count > s.granted_paid_count THEN
  PERFORM public.reset_plan_credits(s.user_id,_credits,'razorpay:'||_id||':'||_paid_count::text);
  UPDATE public.subscriptions SET granted_paid_count=_paid_count WHERE id=s.id;
 END IF;
END; $$;
REVOKE ALL ON FUNCTION public.sync_razorpay_subscription_v2(text,text,text,timestamptz,timestamptz,integer,numeric,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.sync_razorpay_subscription_v2(text,text,text,timestamptz,timestamptz,integer,numeric,timestamptz) TO service_role;
REVOKE ALL ON FUNCTION public.sync_razorpay_subscription(text,text,text,timestamptz,timestamptz,integer) FROM service_role;
COMMENT ON FUNCTION public.sync_razorpay_subscription(text,text,text,timestamptz,timestamptz,integer) IS 'DEPRECATED: v2 uses shared plan allowances and rejects stale verification results.';