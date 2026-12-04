import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const PREMASE_CLOSED_MESSAGE = "Buy projects is launching soon. It will be open here shortly.";
type Environment = "sandbox" | "live";
type PurchaseReadContext = { userId: string; supabase: SupabaseClient<Database> };

/**
 * The Buy projects area is locked until it is opened from the admin panel.
 * The flag lives in the same public-readable settings row as website
 * availability, so every checkout path can be checked on the server.
 */
export function createPublishableReadClient() {
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) throw new Error(PREMASE_CLOSED_MESSAGE);
  return createClient(url, key, {
    global: {
      fetch: (input, init) => {
        const headers = new Headers(
          typeof Request !== "undefined" && input instanceof Request ? input.headers : undefined,
        );
        if (init?.headers) new Headers(init.headers).forEach((value, name) => headers.set(name, value));
        headers.delete("Authorization");
        headers.set("apikey", key);
        return fetch(input, { ...init, headers });
      },
    },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function isPremadeOpen(): Promise<boolean> {
  const { data, error } = await createPublishableReadClient()
    .from("site_availability")
    .select("premade_enabled")
    .eq("id", true)
    .maybeSingle();
  if (error || !data) return false; // fail closed: unreadable settings keep the store locked
  return data.premade_enabled === true;
}

/** Preserve payment recovery when configured without making ownership reads depend on it. */
async function reconcilePendingPurchases(context: PurchaseReadContext, environment: Environment) {
  const { configuredRazorpayEnvironment, confirmOrder } = await import("@/lib/razorpay.server");
  if (configuredRazorpayEnvironment() !== environment) return;
  const { data: pending, error } = await context.supabase
    .from("razorpay_orders").select("id")
    .eq("user_id", context.userId).eq("environment", environment).eq("status", "pending");
  if (error) throw error;
  for (const order of pending ?? []) await confirmOrder(order.id);
}

export const getProjectPurchase = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ id: z.string().min(1), environment: z.enum(["sandbox", "live"]) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    await reconcilePendingPurchases(context, data.environment);
    const { data: purchase, error } = await context.supabase
      .from("project_purchases")
      .select("project_id")
      .eq("catalog_project_id", data.id)
      .eq("environment", data.environment)
      .eq("user_id", context.userId)
      .eq("status", "completed")
      .maybeSingle();
    if (error) throw new Error("We couldn't check this purchase.");
    return { owned: Boolean(purchase), projectId: purchase?.project_id ?? null };
  });

export const listProjectPurchases = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ environment: z.enum(["sandbox", "live"]) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    await reconcilePendingPurchases(context, data.environment);
    const { data: purchases, error } = await context.supabase
      .from("project_purchases")
      .select("catalog_project_id,project_id")
      .eq("environment", data.environment)
      .eq("user_id", context.userId)
      .eq("status", "completed");
    if (error) throw new Error("We couldn't load your purchased projects.");
    return purchases ?? [];
  });
