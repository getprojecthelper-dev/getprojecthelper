import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { getPlan } from "@/lib/plans";
import { cancellationAtCycleEnd, subscriptionHasAccess } from "@/lib/payment-rules";
const input = z.object({ environment: z.enum(["sandbox", "live"]) });

export const getMyPlan = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => input.parse(i))
  .handler(async ({ data, context }) => {
    const { configuredRazorpayEnvironment, syncSubscription } = await import("@/lib/razorpay.server");
    const environment = data.environment;
    const { data: rows, error } = await context.supabase.from("subscriptions").select("*").eq("user_id", context.userId).eq("environment", environment).order("created_at", { ascending: false });
    if (error) throw error;
    if (configuredRazorpayEnvironment() === environment) {
      for (const row of rows ?? []) {
        if (row.payment_provider === "razorpay" && row.provider_subscription_id && !["canceled", "completed", "expired"].includes(row.status)) await syncSubscription(row.provider_subscription_id);
      }
    }
    const { data: subscriptions, error: readError } = await context.supabase.from("subscriptions").select("*").eq("user_id", context.userId).eq("environment", environment).order("created_at", { ascending: false });
    if (readError) throw readError;
    const sub = subscriptions?.filter(s => subscriptionHasAccess(s.status, s.current_period_end)).sort((a, b) => getPlan(b.plan).projectLimit - getPlan(a.plan).projectLimit)[0];
    return { plan: getPlan(sub?.plan ?? "free").id, status: sub?.status ?? null, periodEnd: sub?.current_period_end ?? null, cancelAtPeriodEnd: Boolean(sub?.cancel_at_period_end), provider: sub?.payment_provider ?? null, currency: sub?.currency ?? null, amount: sub?.amount_cents ?? null };
  });
export const changePlan = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => input.extend({ plan: z.enum(["starter", "student", "professional"]) }).parse(i))
  .handler(async ({ data, context }) => {
    const { razorpayConfig, razorpay, syncSubscription, getOrCreatePlan } = await import("@/lib/razorpay.server");
    const { data: rows, error } = await context.supabase.from("subscriptions").select("*").eq("user_id", context.userId).eq("environment", razorpayConfig().environment).eq("payment_provider", "razorpay").in("status", ["active", "authenticated"]).order("created_at", { ascending: false });
    if (error) throw error;
    const sub = rows?.[0];
    if (!sub?.provider_subscription_id) throw new Error("Your previous-provider subscription cannot be changed here. Contact support to cancel it before starting a new plan.");
    const planId = await getOrCreatePlan(data.plan, sub.currency === "INR" ? "INR" : "USD");
    try {
      await razorpay(`subscriptions/${sub.provider_subscription_id}`, { method: "PATCH", body: { plan_id: planId, schedule_change_at: "now" } });
    } catch (error) {
      throw new Error(`${error instanceof Error ? error.message : "Plan change failed."} For UPI or bank mandates, cancel at period end and start the new plan after that date.`);
    }
    await syncSubscription(sub.provider_subscription_id);
    return { ok: true };
  });
export const cancelPlan = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => input.parse(i))
  .handler(async ({ context }) => {
    const { razorpayConfig, razorpay, syncSubscription, adminDb } = await import("@/lib/razorpay.server");
    const { data: rows, error } = await context.supabase.from("subscriptions").select("*").eq("user_id", context.userId).eq("environment", razorpayConfig().environment).order("created_at", { ascending: false });
    if (error) throw error;
    const sub = rows?.find(s => s.payment_provider === "razorpay" && ["created", "authenticated", "active", "past_due", "halted"].includes(s.status));
    if (!sub?.provider_subscription_id) throw new Error("Your previous-provider subscription must be canceled through its original billing receipt or support.");
    const verified = await syncSubscription(sub.provider_subscription_id);
    if (!verified) throw new Error("Subscription could not be verified.");
    const atEnd = cancellationAtCycleEnd(verified.status);
    await razorpay(`subscriptions/${sub.provider_subscription_id}/cancel`, { method: "POST", body: { cancel_at_cycle_end: atEnd ? 1 : 0 } });
    const db = await adminDb();
    const { error: saveError } = await db.from("subscriptions").update({ cancel_at_period_end: atEnd }).eq("id", sub.id).eq("user_id", context.userId);
    if (saveError) throw saveError;
    await syncSubscription(sub.provider_subscription_id);
    return { ok: true };
  });
