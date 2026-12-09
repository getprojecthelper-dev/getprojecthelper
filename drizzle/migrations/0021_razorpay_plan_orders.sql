CREATE TABLE IF NOT EXISTS public.razorpay_plan_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  plan_id text NOT NULL CHECK (plan_id IN ('starter','student','professional')),
  environment text NOT NULL CHECK (environment IN ('sandbox','live')),
  amount_minor integer NOT NULL CHECK (amount_minor BETWEEN 100 AND 10000000),
  currency text NOT NULL CHECK (currency IN ('INR','USD')),
  provider_order_id text UNIQUE,
  provider_payment_id text UNIQUE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid')),
  subscription_id uuid REFERENCES public.subscriptions(id),
  checkout_started_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz,
  CHECK ((status = 'paid' AND provider_payment_id IS NOT NULL AND subscription_id IS NOT NULL AND paid_at IS NOT NULL) OR status = 'pending')
);
GRANT SELECT ON public.razorpay_plan_orders TO authenticated;
GRANT ALL ON public.razorpay_plan_orders TO service_role;
ALTER TABLE public.razorpay_plan_orders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS razorpay_plan_orders_owner_read ON public.razorpay_plan_orders;
CREATE POLICY razorpay_plan_orders_owner_read ON public.razorpay_plan_orders FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE INDEX IF NOT EXISTS razorpay_plan_orders_user_pending ON public.razorpay_plan_orders(user_id, environment, created_at DESC) WHERE status = 'pending';

CREATE OR REPLACE FUNCTION public.current_plan(_user_id uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((
    SELECT plan FROM public.subscriptions
    WHERE user_id = _user_id AND current_period_end > now()
      AND (
        (payment_provider = 'razorpay' AND provider_subscription_id IS NOT NULL AND status IN ('active','past_due','canceled','completed','expired'))
        OR (payment_provider = 'razorpay_one_time' AND provider_subscription_id IS NULL AND status = 'active')
        OR (payment_provider = 'legacy' AND status IN ('active','trialing','past_due','canceled'))
      )
    ORDER BY CASE plan WHEN 'professional' THEN 3 WHEN 'student' THEN 2 WHEN 'starter' THEN 1 ELSE 0 END DESC
    LIMIT 1
  ), 'free');
$$;
REVOKE ALL ON FUNCTION public.current_plan(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.current_plan(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.fulfill_razorpay_plan_order(_id uuid, _payment_id text, _credits numeric)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o public.razorpay_plan_orders%ROWTYPE; sid uuid;
BEGIN
  IF _credits < 0 OR _credits > 10000000 THEN RAISE EXCEPTION 'Invalid allowance'; END IF;
  SELECT * INTO o FROM public.razorpay_plan_orders WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Unknown plan order'; END IF;
  IF o.status = 'paid' THEN
    IF o.provider_payment_id <> _payment_id OR o.subscription_id IS NULL THEN RAISE EXCEPTION 'Paid order mismatch'; END IF;
    RETURN o.subscription_id;
  END IF;
  IF o.provider_order_id IS NULL THEN RAISE EXCEPTION 'Provider order not ready'; END IF;
  INSERT INTO public.subscriptions (user_id, payment_provider, plan, status, amount_cents, currency, environment, current_period_start, current_period_end, paid_count, granted_paid_count)
  VALUES (o.user_id, 'razorpay_one_time', o.plan_id, 'active', o.amount_minor, o.currency, o.environment, now(), now() + interval '1 month', 1, 1)
  RETURNING id INTO sid;
  PERFORM public.reset_plan_credits(o.user_id, _credits, 'razorpay-one-time:' || o.provider_order_id);
  UPDATE public.razorpay_plan_orders SET status = 'paid', provider_payment_id = _payment_id, subscription_id = sid, paid_at = now() WHERE id = o.id AND status = 'pending';
  RETURN sid;
END;
$$;
REVOKE ALL ON FUNCTION public.fulfill_razorpay_plan_order(uuid,text,numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fulfill_razorpay_plan_order(uuid,text,numeric) TO service_role;
NOTIFY pgrst, 'reload schema';