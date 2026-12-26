ALTER TABLE public.razorpay_plan_orders
  ADD COLUMN IF NOT EXISTS refunded_at timestamptz,
  ADD COLUMN IF NOT EXISTS refund_reason text;

ALTER TABLE public.razorpay_plan_orders DROP CONSTRAINT IF EXISTS razorpay_plan_orders_status_check;
ALTER TABLE public.razorpay_plan_orders ADD CONSTRAINT razorpay_plan_orders_status_check
  CHECK (status IN ('pending','paid','refunded'));
ALTER TABLE public.razorpay_plan_orders DROP CONSTRAINT IF EXISTS razorpay_plan_orders_check;
ALTER TABLE public.razorpay_plan_orders ADD CONSTRAINT razorpay_plan_orders_check
  CHECK (
    status = 'pending'
    OR (status = 'paid' AND provider_payment_id IS NOT NULL AND subscription_id IS NOT NULL AND paid_at IS NOT NULL)
    OR (status = 'refunded' AND provider_payment_id IS NOT NULL AND subscription_id IS NOT NULL AND refunded_at IS NOT NULL)
  );

CREATE OR REPLACE FUNCTION public.revoke_razorpay_plan_order(_id uuid, _payment_id text, _reason text)
RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  o public.razorpay_plan_orders%ROWTYPE;
  g public.credit_transactions%ROWTYPE;
  _bal numeric;
  _take numeric := 0;
BEGIN
  IF _reason NOT IN ('refund','dispute') THEN RAISE EXCEPTION 'Invalid refund reason'; END IF;
  SELECT * INTO o FROM public.razorpay_plan_orders WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Unknown plan order'; END IF;
  IF o.status = 'refunded' THEN RETURN 0; END IF;
  IF o.status <> 'paid' OR o.provider_payment_id IS DISTINCT FROM _payment_id THEN RAISE EXCEPTION 'Plan order is not a paid match'; END IF;

  -- End the plan this payment bought.
  UPDATE public.subscriptions
    SET status = 'refunded', current_period_end = LEAST(current_period_end, now())
    WHERE id = o.subscription_id AND payment_provider = 'razorpay_one_time';

  -- Take back what this purchase added, unless a later paid allowance already replaced the balance.
  SELECT * INTO g FROM public.credit_transactions
    WHERE user_id = o.user_id AND kind = 'plan_reset' AND reason = 'razorpay-one-time:' || o.provider_order_id
    ORDER BY created_at DESC LIMIT 1;
  IF FOUND AND NOT EXISTS (
    SELECT 1 FROM public.credit_transactions
    WHERE user_id = o.user_id AND kind = 'plan_reset' AND id <> g.id AND created_at > g.created_at
  ) THEN
    SELECT balance INTO _bal FROM public.credit_balances WHERE user_id = o.user_id FOR UPDATE;
    _take := LEAST(COALESCE(_bal, 0), GREATEST(g.delta, 0));
    IF _take > 0 THEN
      UPDATE public.credit_balances SET balance = balance - _take WHERE user_id = o.user_id;
      INSERT INTO public.credit_transactions (user_id, delta, kind, reason)
      VALUES (o.user_id, -_take, 'plan_refund', 'razorpay-one-time-refund:' || o.provider_order_id);
    END IF;
  END IF;

  UPDATE public.razorpay_plan_orders SET status = 'refunded', refunded_at = now(), refund_reason = _reason WHERE id = o.id;
  RETURN _take;
END;
$$;
REVOKE ALL ON FUNCTION public.revoke_razorpay_plan_order(uuid,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_razorpay_plan_order(uuid,text,text) TO service_role;
NOTIFY pgrst, 'reload schema';