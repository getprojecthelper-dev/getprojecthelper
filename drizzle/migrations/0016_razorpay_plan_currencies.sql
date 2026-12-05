ALTER TABLE public.razorpay_plans
  DROP CONSTRAINT IF EXISTS razorpay_plans_amount_minor_check,
  DROP CONSTRAINT IF EXISTS razorpay_plans_currency_check,
  DROP CONSTRAINT IF EXISTS razorpay_plans_tier_environment_amount_minor_key;

ALTER TABLE public.razorpay_plans
  ADD CONSTRAINT razorpay_plans_currency_check CHECK (currency IN ('INR', 'USD')),
  ADD CONSTRAINT razorpay_plans_amount_minor_check CHECK (
    (currency = 'INR' AND amount_minor >= 100)
    OR (currency = 'USD' AND amount_minor >= 10)
  ),
  ADD CONSTRAINT razorpay_plans_tier_environment_amount_minor_currency_key
    UNIQUE (tier, environment, amount_minor, currency);
