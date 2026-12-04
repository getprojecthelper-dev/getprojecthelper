import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { subscriptionHasAccess } from "@/lib/payment-rules";


/** Permanently removes the signed-in user's account and app data. */
export const deleteMyAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ confirmation: z.literal("DELETE") }).parse(input))
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const userId = context.userId;
    const { razorpay, syncSubscription, razorpayConfig } = await import("@/lib/razorpay.server");
    const { data: subscriptions, error: subscriptionsError } = await supabaseAdmin
      .from("subscriptions")
      .select("provider_subscription_id,payment_provider,environment,status,current_period_end")
      .eq("user_id", userId);

    if (subscriptionsError)
      throw new Error("We couldn't verify your subscriptions. Your account was not deleted.");

    for (const subscription of subscriptions ?? []) {
      if (subscription.payment_provider === "legacy" && !subscriptionHasAccess(subscription.status, subscription.current_period_end)) continue;
      if (!["created", "authenticated", "active", "trialing", "past_due", "paused", "halted"].includes(subscription.status)) continue;
      if (subscription.payment_provider !== "razorpay") throw new Error("Cancel your previous-provider subscription using its billing receipt or support before deleting your account.");
      if (!subscription.provider_subscription_id || subscription.environment !== razorpayConfig().environment) throw new Error("Contact support to cancel your other billing-mode subscription before deleting your account.");
      await razorpay(`subscriptions/${subscription.provider_subscription_id}/cancel`, { method: "POST", body: { cancel_at_cycle_end: 0 } });
      await syncSubscription(subscription.provider_subscription_id);
    }

    // These tables keep user IDs without auth.users foreign keys, so remove
    // their rows explicitly. Project-owned rows cascade when projects go.
    const ownedRows: Array<[string, "user_id" | "id"]> = [
      ["documents", "user_id"],
      ["ai_usage_events", "user_id"],
      ["credit_transactions", "user_id"],
      ["credit_balances", "user_id"],
      ["code_redemptions", "user_id"],
      ["project_purchases", "user_id"],
      ["razorpay_orders", "user_id"],
      ["razorpay_subscription_checkouts", "user_id"],
      ["subscriptions", "user_id"],
      ["user_roles", "user_id"],
      ["projects", "user_id"],
      ["profiles", "id"],
    ];

    for (const [table, column] of ownedRows) {
      const { error } = await supabaseAdmin
        .from(table as never)
        .delete()
        .eq(column as never, userId);
      if (error)
        throw new Error("We couldn't finish removing your account data. Please contact support.");
    }

    const { error: deleteError } = await supabaseAdmin.auth.admin.deleteUser(userId);
    if (deleteError) {
      console.error("Account auth deletion failed after data cleanup", deleteError);
      throw new Error(
        "Your account data was removed, but account closure did not finish. Please contact support.",
      );
    }

    return { ok: true };
  });
