CREATE TABLE IF NOT EXISTS public.subscription_plan_prices (
  plan_id text PRIMARY KEY CHECK (plan_id IN ('starter','student','professional')),
  inr_price_minor integer NOT NULL CHECK (inr_price_minor BETWEEN 100 AND 10000000),
  usd_price_minor integer NOT NULL CHECK (usd_price_minor BETWEEN 100 AND 10000000),
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.subscription_plan_prices FROM anon, authenticated;
GRANT ALL ON public.subscription_plan_prices TO service_role;
ALTER TABLE public.subscription_plan_prices ENABLE ROW LEVEL SECURITY;
INSERT INTO public.subscription_plan_prices (plan_id, inr_price_minor, usd_price_minor)
VALUES ('starter',19900,100),('student',39900,499),('professional',99900,1199)
ON CONFLICT (plan_id) DO NOTHING;
NOTIFY pgrst, 'reload schema';