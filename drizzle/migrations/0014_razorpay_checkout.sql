ALTER TABLE public.subscriptions ADD COLUMN IF NOT EXISTS payment_provider text NOT NULL DEFAULT 'legacy', ADD COLUMN IF NOT EXISTS provider_subscription_id text UNIQUE, ADD COLUMN IF NOT EXISTS provider_plan_id text, ADD COLUMN IF NOT EXISTS paid_count integer NOT NULL DEFAULT 0, ADD COLUMN IF NOT EXISTS granted_paid_count integer NOT NULL DEFAULT 0;
COMMENT ON COLUMN public.subscriptions.paddle_subscription_id IS 'DEPRECATED: retained for historical records; new checkout uses provider_subscription_id.';
COMMENT ON COLUMN public.subscriptions.paddle_customer_id IS 'DEPRECATED: retained for historical records only.';
COMMENT ON COLUMN public.premade_listings.provider_price_id IS 'DEPRECATED: checkout uses stored price_minor, not an external price catalog.';
CREATE TABLE public.razorpay_plans (id text PRIMARY KEY, tier text NOT NULL CHECK(tier IN ('starter','student','professional')), environment text NOT NULL CHECK(environment IN ('sandbox','live')), amount_minor integer NOT NULL CHECK(amount_minor >= 100), currency text NOT NULL DEFAULT 'INR' CHECK(currency='INR'), UNIQUE(tier,environment,amount_minor));
GRANT ALL ON public.razorpay_plans TO service_role;
ALTER TABLE public.razorpay_plans ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.razorpay_orders (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, listing_id uuid NOT NULL, environment text NOT NULL CHECK(environment IN ('sandbox','live')), amount_minor integer NOT NULL CHECK(amount_minor >= 100), currency text NOT NULL DEFAULT 'INR' CHECK(currency='INR'), provider_order_id text UNIQUE, provider_payment_id text, status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','paid')), project_id uuid, listing_snapshot jsonb NOT NULL, checkout_started_at timestamptz NOT NULL DEFAULT now(), created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(user_id,listing_id,environment));
GRANT SELECT ON public.razorpay_orders TO authenticated;
GRANT ALL ON public.razorpay_orders TO service_role;
ALTER TABLE public.razorpay_orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY razorpay_orders_owner_read ON public.razorpay_orders FOR SELECT TO authenticated USING(auth.uid()=user_id);
CREATE INDEX razorpay_orders_user_pending ON public.razorpay_orders(user_id,environment) WHERE status='pending';
CREATE INDEX subscriptions_user_provider ON public.subscriptions(user_id,environment,created_at DESC);
CREATE OR REPLACE FUNCTION public.current_plan(_user_id uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT COALESCE((SELECT plan FROM public.subscriptions WHERE user_id=_user_id AND ((payment_provider='razorpay' AND provider_subscription_id IS NOT NULL AND current_period_end > now() AND status IN ('active','past_due','canceled','completed','expired')) OR (payment_provider='legacy' AND current_period_end > now() AND status IN ('active','trialing','past_due','canceled'))) ORDER BY CASE plan WHEN 'professional' THEN 3 WHEN 'student' THEN 2 WHEN 'starter' THEN 1 ELSE 0 END DESC LIMIT 1),'free');
$$;
REVOKE ALL ON FUNCTION public.current_plan(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.current_plan(uuid) TO service_role;
CREATE OR REPLACE FUNCTION public.sync_razorpay_subscription(_id text,_provider_plan text,_status text,_start timestamptz,_end timestamptz,_paid_count integer) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.subscriptions%ROWTYPE; p public.razorpay_plans%ROWTYPE; allowance numeric; mapped_status text;
BEGIN
 SELECT * INTO s FROM public.subscriptions WHERE provider_subscription_id=_id AND payment_provider='razorpay' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unknown subscription'; END IF;
 SELECT * INTO p FROM public.razorpay_plans WHERE id=_provider_plan AND environment=s.environment;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unknown subscription plan'; END IF;
 IF _paid_count < s.paid_count THEN RETURN; END IF;
 mapped_status := CASE _status WHEN 'pending' THEN 'past_due' WHEN 'cancelled' THEN 'canceled' ELSE _status END;
 UPDATE public.subscriptions SET provider_plan_id=p.id,plan=p.tier,status=mapped_status,amount_cents=p.amount_minor,currency=p.currency,current_period_start=_start,current_period_end=COALESCE(_end,s.current_period_end),paid_count=_paid_count WHERE id=s.id;
 IF _status IN ('active','pending') AND _paid_count > s.granted_paid_count THEN
  allowance := CASE p.tier WHEN 'starter' THEN 1000 WHEN 'student' THEN 1000 WHEN 'professional' THEN 3000 END;
  PERFORM public.reset_plan_credits(s.user_id,allowance,'razorpay:'||_id||':'||_paid_count::text);
  UPDATE public.subscriptions SET granted_paid_count=_paid_count WHERE id=s.id;
 END IF;
END; $$;
REVOKE ALL ON FUNCTION public.sync_razorpay_subscription(text,text,text,timestamptz,timestamptz,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.sync_razorpay_subscription(text,text,text,timestamptz,timestamptz,integer) TO service_role;
CREATE OR REPLACE FUNCTION public.fulfill_razorpay_order(_id uuid,_payment_id text,_tasks jsonb,_docs jsonb,_template text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE o public.razorpay_orders%ROWTYPE; pid uuid;
BEGIN
 SELECT * INTO o FROM public.razorpay_orders WHERE id=_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unknown order'; END IF;
 IF o.status='paid' THEN RETURN o.project_id; END IF;
 INSERT INTO public.projects(user_id,name,description,domain,purpose,template,current_stage,code_complexity) VALUES(o.user_id,o.listing_snapshot->>'title',o.listing_snapshot->>'description',o.listing_snapshot->>'domain','academic',_template,'planning','intermediate') RETURNING id INTO pid;
 INSERT INTO public.tasks(user_id,project_id,title,stage,status,priority) SELECT o.user_id,pid,t->>'title',t->>'stage','not_started','medium' FROM jsonb_array_elements(_tasks) t;
 INSERT INTO public.document_sections(user_id,project_id,title,position,status) SELECT o.user_id,pid,d->>'title',(d->>'position')::integer,'not_started' FROM jsonb_array_elements(_docs) d;
 INSERT INTO public.project_purchases(user_id,catalog_project_id,payment_transaction_id,project_id,status,environment,amount_minor,currency) VALUES(o.user_id,o.listing_id::text,_payment_id,pid,'completed',o.environment,o.amount_minor,o.currency);
 UPDATE public.razorpay_orders SET status='paid',provider_payment_id=_payment_id,project_id=pid WHERE id=o.id AND status='pending';
 RETURN pid;
END; $$;
REVOKE ALL ON FUNCTION public.fulfill_razorpay_order(uuid,text,jsonb,jsonb,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fulfill_razorpay_order(uuid,text,jsonb,jsonb,text) TO service_role;