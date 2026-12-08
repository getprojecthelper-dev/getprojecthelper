import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertAdmin } from "@/lib/admin-codes";
import { PLANS, type PlanId } from "@/lib/plans";

const priceInput = z.object({
  planId: z.enum(["starter", "student", "professional"]),
  inrPrice: z.number().min(1).max(100000).refine((v) => Number.isInteger(v * 100), "INR price must have at most two decimal places."),
  usdPrice: z.number().min(1).max(100000).refine((v) => Number.isInteger(v * 100), "USD price must have at most two decimal places."),
});
export type SubscriptionPlanPrice = { planId: PlanId; name: string; inrPrice: number; usdPrice: number };

export const listSubscriptionPlanPrices = createServerFn({ method: "GET" }).handler(async () => {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.from("subscription_plan_prices").select("plan_id,inr_price_minor,usd_price_minor");
  const tableMissing = error?.code === "42P01" || error?.code === "PGRST205";
  if (error && !tableMissing) throw new Error("Subscription prices could not be loaded.");
  return PLANS.filter((p) => p.priceId).map((plan) => {
    const row = data?.find((item) => item.plan_id === plan.id);
    return { planId: plan.id, name: plan.name, inrPrice: row ? row.inr_price_minor / 100 : plan.inrPrice, usdPrice: row ? row.usd_price_minor / 100 : plan.usdPrice };
  });
});

export const saveSubscriptionPlanPrice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => priceInput.parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const plan = PLANS.find((item) => item.id === data.planId);
    if (!plan?.priceId) throw new Error("This subscription plan cannot be edited.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("subscription_plan_prices").upsert({
      plan_id: data.planId,
      inr_price_minor: Math.round(data.inrPrice * 100),
      usd_price_minor: Math.round(data.usdPrice * 100),
      updated_at: new Date().toISOString(),
    }, { onConflict: "plan_id" });
    if (error) throw new Error(error.code === "42P01" || error.code === "PGRST205" ? "Apply the subscription pricing database migration before saving prices." : "Subscription prices could not be saved.");
    return { ok: true };
  });
