import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { getTemplate } from "@/lib/project-domain";
import { getPlan } from "@/lib/plans";
import { isFullyPaid, paidOrderSchema, moneySchema } from "@/lib/payment-rules";

const GATEWAY_URL = "https://connector-gateway.lovable.dev/razorpay";

/** Read-only screens can select stored records even when checkout is not configured. */
export function paymentEnvironment() {
  return process.env["RAZORPAY_CONNECTION_KEY_ID"]?.startsWith("rzp_live_") ? "live" as const : "sandbox" as const;
}

/** Provider reconciliation is optional for reads, but never for checkout or verification. */
export function configuredRazorpayEnvironment() {
  if (!process.env["RAZORPAY_CONNECTION_KEY_ID"] || !process.env["RAZORPAY_CONNECTION_KEY"] || !process.env["LOVABLE_API_KEY"]) return null;
  return paymentEnvironment();
}

let rememberedMode: string | null = null;
/** Tells the database which mode is live, so its project limit ignores plans from the other one. */
export async function rememberPaymentMode() {
  const environment = configuredRazorpayEnvironment();
  if (!environment || rememberedMode === environment) return;
  try {
    const { error } = await (await adminDb()).from("payment_mode").upsert({ id: true, environment, updated_at: new Date().toISOString() });
    if (error) throw error;
    rememberedMode = environment;
  } catch (error) {
    console.error("payment mode could not be saved", error);
  }
}

export function razorpayConfig() {
  const keyId = process.env["RAZORPAY_CONNECTION_KEY_ID"];
  const environment = configuredRazorpayEnvironment();
  if (!keyId || !environment) throw new Error("Payments are not set up yet.");
  return { keyId, environment };
}
export async function razorpay(path: string, init: { method?: string; body?: unknown; deadline?: number } = {}): Promise<unknown> {
  razorpayConfig();
  const response = await fetch(`${GATEWAY_URL}/${path}`, {
    method: init.method ?? "GET",
    headers: { Authorization: `Bearer ${process.env["LOVABLE_API_KEY"]}`, "X-Connection-Api-Key": String(process.env["RAZORPAY_CONNECTION_KEY"]), "Content-Type": "application/json" },
    ...(init.body ? { body: JSON.stringify(init.body) } : {}),
    signal: AbortSignal.timeout(Math.max(1, Math.min(3000, (init.deadline ?? Date.now() + 3000) - Date.now()))),
  });
  if (!response.ok) {
    const body = await response.text();
    console.error(`Razorpay request failed [${response.status}]: ${body}`);
    let description = body;
    try { const parsed = JSON.parse(body); description = parsed.error?.description ?? parsed.error ?? body; } catch { /* retain provider error */ }
    throw new Error(`Razorpay [${response.status}]: ${description}`);
  }
  return response.json();
}

function signatureMatches(message: string, signature: string) {
  const secret = process.env["RAZORPAY_CONNECTION_KEY"];
  if (!secret || !/^[a-f0-9]{64}$/i.test(signature)) return false;
  const expected = createHmac("sha256", secret).update(message, "utf8").digest();
  const actual = Buffer.from(signature, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** Verify checkout callbacks with the server-stored provider ID and server-only API secret. */
export function verifyOrderPaymentSignature(orderId: string, paymentId: string, signature: string) {
  return signatureMatches(`${orderId}|${paymentId}`, signature);
}
export function verifySubscriptionPaymentSignature(subscriptionId: string, paymentId: string, signature: string) {
  return signatureMatches(`${paymentId}|${subscriptionId}`, signature);
}

export async function adminDb() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}
const subscriptionSchema = z.object({ id: z.string(), plan_id: z.string(), status: z.string(), current_start: z.number().nullable(), current_end: z.number().nullable(), paid_count: z.number().int().nonnegative() });
const iso = (time: number | null) => time ? new Date(time * 1000).toISOString() : null;
export async function syncSubscription(id: string, deadline?: number) {
  const db = await adminDb();
  const { data: stored, error } = await db.from("subscriptions").select("id,environment").eq("provider_subscription_id", id).eq("payment_provider", "razorpay").maybeSingle();
  if (error) throw error;
  if (!stored) return null;
  if (stored.environment !== razorpayConfig().environment) return null;
  const checkedAt = new Date().toISOString();
  const sub = subscriptionSchema.parse(await razorpay(`subscriptions/${id}`, deadline ? { deadline } : {}));
  if (sub.id !== id) throw new Error("Subscription could not be verified.");
  const { data: plan, error: planError } = await db.from("razorpay_plans").select("tier").eq("id", sub.plan_id).eq("environment", stored.environment).single();
  if (planError || !plan) throw planError ?? new Error("Subscription plan could not be verified.");
  const { error: saveError } = await db.rpc("sync_razorpay_subscription_v2", { _id: id, _provider_plan: sub.plan_id, _status: sub.status, _start: iso(sub.current_start) as string, _end: iso(sub.current_end) as string, _paid_count: sub.paid_count, _credits: getPlan(plan.tier).credits, _checked_at: checkedAt });
  if (saveError) throw saveError;
  return sub;
}

/** Razorpay plan IDs are scoped to the connected account and mode. Repair a cached
 * ID only when Razorpay explicitly says that identifier does not exist. */
export function isInvalidRazorpayId(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return /^Razorpay \[(?:400|404)\]:/i.test(message)
    && /(?:id provided is invalid|id does not exist|could not be found|not found)/i.test(message);
}

async function subscriptionPriceMinor(tier: "starter" | "student" | "professional", currency: "INR" | "USD") {
  const db = await adminDb();
  const { data, error } = await db.from("subscription_plan_prices").select("inr_price_minor,usd_price_minor").eq("plan_id", tier).maybeSingle();
  if (error) throw error;
  const fallback = getPlan(tier);
  const amount = data ? (currency === "INR" ? data.inr_price_minor : data.usd_price_minor) : Math.round(((currency === "USD" ? fallback.usdPrice : fallback.inrPrice) ?? fallback.inrPrice) * 100);
  if (!Number.isSafeInteger(amount) || amount < 100 || amount > 10_000_000) throw new Error("This subscription price is not supported.");
  return amount;
}

export async function replaceMissingRazorpayPlan(tier: "starter" | "student" | "professional", staleId: string, currency: "INR" | "USD") {
  const db = await adminDb();
  const plan = getPlan(tier);
  const amount = await subscriptionPriceMinor(tier, currency);
  const environment = razorpayConfig().environment;
  const created = z.object({ id: z.string() }).parse(await razorpay("plans", {
    method: "POST",
    body: { period: "monthly", interval: 1, item: { name: `Project Helper ${plan.name}`, amount, currency } },
  }));
  const { data: replaced, error: replaceError } = await db.from("razorpay_plans")
    .update({ id: created.id })
    .eq("tier", tier).eq("environment", environment).eq("amount_minor", amount).eq("currency", currency).eq("id", staleId)
    .select("id").maybeSingle();
  if (replaceError) throw replaceError;
  if (replaced) return replaced.id;

  // Another checkout may have repaired the same mapping concurrently. Use its winner.
  const { data: current, error: readError } = await db.from("razorpay_plans").select("id")
    .eq("tier", tier).eq("environment", environment).eq("amount_minor", amount).eq("currency", currency).maybeSingle();
  if (readError || !current) throw readError ?? new Error("Razorpay plan could not be saved.");
  return current.id;
}

export async function getOrCreatePlan(tier: "starter" | "student" | "professional", currency: "INR" | "USD") {
  const db = await adminDb();
  const plan = getPlan(tier);
  const amount = await subscriptionPriceMinor(tier, currency);
  const minimum = 100;
  if (!Number.isSafeInteger(amount) || amount < minimum || amount > 10_000_000)
    throw new Error("This subscription price is not supported.");
  const environment = razorpayConfig().environment;
  const { data: stored, error } = await db
    .from("razorpay_plans")
    .select("id")
    .eq("tier", tier)
    .eq("environment", environment)
    .eq("amount_minor", amount)
    .eq("currency", currency)
    .maybeSingle();
  if (error) throw error;
  if (stored) return stored.id;
  const created = z.object({ id: z.string() }).parse(
    await razorpay("plans", {
      method: "POST",
      body: {
        period: "monthly",
        interval: 1,
        item: { name: `Project Helper ${plan.name}`, amount, currency },
      },
    }),
  );
  const { error: saveError } = await db.from("razorpay_plans").insert({
    id: created.id,
    tier,
    environment,
    amount_minor: amount,
    currency,
  });
  if (saveError && saveError.code !== "23505") throw saveError;
  const { data: saved, error: readError } = await db
    .from("razorpay_plans")
    .select("id")
    .eq("tier", tier)
    .eq("environment", environment)
    .eq("amount_minor", amount)
    .eq("currency", currency)
    .single();
  if (readError || !saved) throw readError ?? new Error("Plan could not be saved.");
  return saved.id;
}
const snapshotSchema = z.object({ title: z.string(), description: z.string(), domain: z.enum(["software", "data_science", "project_management"]) });
const paymentsSchema = z.object({ items: z.array(z.object({ id: z.string(), order_id: z.string(), status: z.string(), amount: z.number(), currency: z.string() })) });
export async function confirmOrder(id: string, deadline?: number, expectedPaymentId?: string) {
  const db = await adminDb();
  const { data: stored, error } = await db.from("razorpay_orders").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!stored) return { paid: false, projectId: null };
  if (stored.status === "paid") return { paid: true, projectId: stored.project_id };
  if (!stored.provider_order_id || stored.environment !== razorpayConfig().environment) return { paid: false, projectId: null };
  const order = paidOrderSchema.parse(await razorpay(`orders/${stored.provider_order_id}`, deadline ? { deadline } : {}));
  if (order.id !== stored.provider_order_id || order.amount !== stored.amount_minor || order.currency !== stored.currency) throw new Error("Payment amount could not be verified.");
  let paymentId: string | undefined;
  if (isFullyPaid(order, stored.amount_minor, stored.currency)) {
    const payments = paymentsSchema.parse(await razorpay(`orders/${order.id}/payments`, deadline ? { deadline } : {}));
    paymentId = payments.items.find(p => p.order_id === order.id && p.status === "captured" && p.amount === stored.amount_minor && p.currency === stored.currency)?.id;
  } else if (order.status === "attempted") {
    const payments = paymentsSchema.parse(await razorpay(`orders/${order.id}/payments`, deadline ? { deadline } : {}));
    const authorized = payments.items.find(p => p.order_id === order.id && p.status === "authorized" && p.amount === stored.amount_minor && p.currency === stored.currency);
    if (authorized) {
      const captured = z.object({ id: z.string(), status: z.string(), amount: z.number(), currency: z.string() }).parse(await razorpay(`payments/${authorized.id}/capture`, { method: "POST", ...(deadline ? { deadline } : {}), body: { amount: stored.amount_minor, currency: stored.currency } }));
      if (captured.status === "captured" && captured.amount === stored.amount_minor && captured.currency === stored.currency && captured.id === authorized.id) paymentId = captured.id;
    }
  }
  if (!paymentId || (expectedPaymentId && paymentId !== expectedPaymentId)) return { paid: false, projectId: null };
  const snapshot = snapshotSchema.parse(stored.listing_snapshot);
  const template = getTemplate(snapshot.domain);
  const { data: projectId, error: fulfilError } = await db.rpc("fulfill_razorpay_order", { _id: id, _payment_id: paymentId, _template: template.value, _tasks: template.starterTasks.map(t => ({ title: t.title, stage: t.stage })), _docs: template.documentSections.map((title, position) => ({ title, position })) });
  if (fulfilError) throw fulfilError;
  return { paid: true, projectId };
}

const oneTimePlanOrderSchema = z.object({
  id: z.string().uuid(), user_id: z.string().uuid(), plan_id: z.enum(["starter", "student", "professional"]),
  environment: z.enum(["sandbox", "live"]), amount_minor: z.number().int().positive(),
  currency: z.enum(["INR", "USD"]), provider_order_id: z.string().nullable(), provider_payment_id: z.string().nullable(),
  status: z.enum(["pending", "paid", "refunded"]), subscription_id: z.string().uuid().nullable(),
});
export async function confirmOneTimePlanOrder(id: string, deadline?: number) {
  const db = await adminDb();
  const { data: raw, error } = await db.from("razorpay_plan_orders").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!raw) return { paid: false };
  const stored = oneTimePlanOrderSchema.parse(raw);
  if (stored.status === "refunded") return { paid: false };
  if (stored.status === "paid") return { paid: true, subscriptionId: stored.subscription_id };
  if (!stored.provider_order_id || stored.environment !== razorpayConfig().environment) return { paid: false };
  const options = deadline ? { deadline } : {};
  const order = paidOrderSchema.parse(await razorpay(`orders/${stored.provider_order_id}`, options));
  if (order.id !== stored.provider_order_id || order.amount !== stored.amount_minor || order.currency !== stored.currency) throw new Error("Payment amount could not be verified.");
  let paymentId: string | undefined;
  if (isFullyPaid(order, stored.amount_minor, stored.currency)) {
    const payments = paymentsSchema.parse(await razorpay(`orders/${order.id}/payments`, options));
    paymentId = payments.items.find(p => p.order_id === order.id && p.status === "captured" && p.amount === stored.amount_minor && p.currency === stored.currency)?.id;
  } else if (order.status === "attempted") {
    const payments = paymentsSchema.parse(await razorpay(`orders/${order.id}/payments`, options));
    const authorized = payments.items.find(p => p.order_id === order.id && p.status === "authorized" && p.amount === stored.amount_minor && p.currency === stored.currency);
    if (authorized) {
      const captured = z.object({ id: z.string(), status: z.string(), amount: z.number(), currency: z.string() }).parse(await razorpay(`payments/${authorized.id}/capture`, { method: "POST", ...options, body: { amount: stored.amount_minor, currency: stored.currency } }));
      if (captured.status === "captured" && captured.amount === stored.amount_minor && captured.currency === stored.currency && captured.id === authorized.id) paymentId = captured.id;
    }
  }
  if (!paymentId) return { paid: false };
  const allowance = getPlan(stored.plan_id).credits;
  const { data: subscriptionId, error: fulfilError } = await db.rpc("fulfill_razorpay_plan_order", {
    _id: stored.id, _payment_id: paymentId, _credits: allowance,
  });
  if (fulfilError) throw fulfilError;
  return { paid: true, subscriptionId };
}

const refundedPaymentSchema = z.object({ id: z.string(), order_id: z.string().nullable(), amount: z.number().int(), amount_refunded: z.number().int().nullable(), currency: z.string() });
const disputeSchema = z.object({ id: z.string(), payment_id: z.string(), status: z.string() });
/** Money returned in full, or lost in a dispute, ends the one-time plan and removes the
 * credits that purchase added. The signed event is only a hint: Razorpay is read again here. */
export async function revokeRefundedPlanOrder(id: string, deadline?: number, disputeId?: string) {
  const db = await adminDb();
  const { data: raw, error } = await db.from("razorpay_plan_orders").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!raw) return { revoked: false };
  const stored = oneTimePlanOrderSchema.parse(raw);
  if (stored.status !== "paid" || !stored.provider_payment_id || !stored.provider_order_id) return { revoked: false };
  if (stored.environment !== razorpayConfig().environment) return { revoked: false };
  const options = deadline ? { deadline } : {};
  const payment = refundedPaymentSchema.parse(await razorpay(`payments/${stored.provider_payment_id}`, options));
  if (payment.id !== stored.provider_payment_id || payment.order_id !== stored.provider_order_id) throw new Error("Refund could not be verified.");
  let reason: "refund" | "dispute" | null = (payment.amount_refunded ?? 0) >= stored.amount_minor ? "refund" : null;
  if (!reason && disputeId) {
    const dispute = disputeSchema.parse(await razorpay(`disputes/${disputeId}`, options));
    if (dispute.id === disputeId && dispute.payment_id === stored.provider_payment_id && dispute.status === "lost") reason = "dispute";
  }
  if (!reason) return { revoked: false };
  const { error: revokeError } = await db.rpc("revoke_razorpay_plan_order", { _id: stored.id, _payment_id: stored.provider_payment_id, _reason: reason });
  if (revokeError) throw revokeError;
  return { revoked: true };
}
