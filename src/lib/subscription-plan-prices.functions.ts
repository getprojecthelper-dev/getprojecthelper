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

export type PendingPriceRequest = { id: string; planId: string; name: string; inrPrice: number; usdPrice: number; requestedByYou: boolean; createdAt: string };

/** Raising a price applies at once; lowering one waits for a different admin to approve it. */
export const saveSubscriptionPlanPrice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => priceInput.parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const plan = PLANS.find((item) => item.id === data.planId);
    if (!plan?.priceId) throw new Error("This subscription plan cannot be edited.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const inr = Math.round(data.inrPrice * 100);
    const usd = Math.round(data.usdPrice * 100);
    const { data: current, error: readError } = await supabaseAdmin.from("subscription_plan_prices").select("inr_price_minor,usd_price_minor").eq("plan_id", data.planId).maybeSingle();
    if (readError) throw new Error("Subscription prices could not be saved.");
    const currentInr = current?.inr_price_minor ?? Math.round(plan.inrPrice * 100);
    const currentUsd = current?.usd_price_minor ?? Math.round(plan.usdPrice * 100);

    if (inr < currentInr || usd < currentUsd) {
      const now = new Date().toISOString();
      // One open request per plan: a newer request replaces the older one.
      await supabaseAdmin.from("subscription_plan_price_requests").update({ status: "rejected", decided_by: context.userId, decided_at: now }).eq("plan_id", data.planId).eq("status", "pending");
      const { error } = await supabaseAdmin.from("subscription_plan_price_requests").insert({ plan_id: data.planId, inr_price_minor: inr, usd_price_minor: usd, requested_by: context.userId });
      if (error) throw new Error("The price reduction could not be sent for approval.");
      return { ok: true, pending: true };
    }

    const { error } = await supabaseAdmin.from("subscription_plan_prices").upsert({
      plan_id: data.planId,
      inr_price_minor: inr,
      usd_price_minor: usd,
      updated_at: new Date().toISOString(),
    }, { onConflict: "plan_id" });
    if (error) throw new Error("Subscription prices could not be saved.");
    return { ok: true, pending: false };
  });

export const listSubscriptionPriceRequests = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<PendingPriceRequest[]> => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin.from("subscription_plan_price_requests").select("id,plan_id,inr_price_minor,usd_price_minor,requested_by,created_at").eq("status", "pending").order("created_at", { ascending: false });
    if (error) throw new Error("Price requests could not be loaded.");
    return (data ?? []).map((row) => ({
      id: row.id,
      planId: row.plan_id,
      name: PLANS.find((plan) => plan.id === row.plan_id)?.name ?? row.plan_id,
      inrPrice: row.inr_price_minor / 100,
      usdPrice: row.usd_price_minor / 100,
      requestedByYou: row.requested_by === context.userId,
      createdAt: row.created_at,
    }));
  });

export const decideSubscriptionPriceRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid(), approve: z.boolean() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const gone = "This request is no longer waiting for approval.";
    if (!data.approve) {
      const { error } = await supabaseAdmin.from("subscription_plan_price_requests").update({ status: "rejected", decided_by: context.userId, decided_at: new Date().toISOString() }).eq("id", data.id).eq("status", "pending");
      if (error) throw new Error("The request could not be updated.");
      return { ok: true };
    }
    const { data: request } = await supabaseAdmin.from("subscription_plan_price_requests").select("requested_by").eq("id", data.id).eq("status", "pending").maybeSingle();
    if (!request) throw new Error(gone);
    if (request.requested_by === context.userId) throw new Error("Another admin must approve a price reduction you requested.");
    // The database repeats the second-admin check and applies the price in one step.
    const { error } = await supabaseAdmin.rpc("approve_subscription_price_request", { _id: data.id, _approver: context.userId });
    if (error) throw new Error(/not_pending/.test(error.message) ? gone : "The price reduction could not be approved.");
    return { ok: true };
  });
