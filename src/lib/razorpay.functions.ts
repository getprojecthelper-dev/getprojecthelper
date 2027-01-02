import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { givesPlan, moneySchema, planInUse } from "@/lib/payment-rules";
import { getPlan } from "@/lib/plans";
import { visitorCountryFromHeaders } from "@/lib/pricing";

export const getPaymentEnvironment = createServerFn({ method: "GET" }).handler(async () => {
  const { paymentEnvironment, rememberPaymentMode } = await import("@/lib/razorpay.server");
  await rememberPaymentMode();
  return { environment: paymentEnvironment() };
});
export const startProjectCheckout = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ listingId: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    const { razorpayConfig, razorpay, adminDb } = await import("@/lib/razorpay.server");
    const config = razorpayConfig();
    const { data: setting, error: settingError } = await context.supabase.from("site_availability").select("premade_enabled").eq("id", true).maybeSingle();
    if (settingError || !setting?.premade_enabled) throw new Error("Buy projects is launching soon.");
    const { data: listing, error: listingError } = await context.supabase.from("premade_listings").select("id,title,description,tech_stack,domain,price_minor,environment").eq("id", data.listingId).eq("is_live", true).eq("is_available", true).eq("environment", config.environment).maybeSingle();
    if (listingError || !listing) throw new Error("This project is not available right now.");
    const amount = moneySchema.parse(listing.price_minor);
    const { data: purchase } = await context.supabase.from("project_purchases").select("id").eq("user_id", context.userId).eq("catalog_project_id", listing.id).eq("environment", config.environment).eq("status", "completed").maybeSingle();
    if (purchase) throw new Error("You already own this project.");
    const db = await adminDb();
    let { data: order, error } = await db.from("razorpay_orders").select("*").eq("user_id", context.userId).eq("listing_id", listing.id).eq("environment", config.environment).maybeSingle();
    if (error) throw error;
    let claimed = false;
    if (!order) {
      const result = await db.from("razorpay_orders").insert({ user_id: context.userId, listing_id: listing.id, environment: config.environment, amount_minor: amount, listing_snapshot: { title: listing.title, description: `${listing.description}

Tech stack: ${listing.tech_stack}`, domain: listing.domain } }).select("*").single();
      if (result.error) throw new Error("Checkout is being prepared. Please try again shortly.");
      order = result.data; claimed = true;
    }
    if (!order) throw new Error("Checkout could not be prepared.");
    if (order.status === "paid") throw new Error("You already own this project.");
    if (!order.provider_order_id) {
      if (!claimed) {
        if (Date.now() - Date.parse(order.checkout_started_at) < 15000) throw new Error("Checkout is being prepared. Please try again shortly.");
        const lease = await db.from("razorpay_orders").update({ checkout_started_at: new Date().toISOString() }).eq("id", order.id).eq("checkout_started_at", order.checkout_started_at).is("provider_order_id", null).select("id").maybeSingle();
        if (lease.error || !lease.data) throw new Error("Checkout is being prepared. Please try again shortly.");
      }
      const created = z.object({ id: z.string(), amount: z.number(), currency: z.string() }).parse(await razorpay("orders", { method: "POST", body: { amount: order.amount_minor, currency: order.currency, receipt: order.id, notes: { orderId: order.id } } }));
      if (created.amount !== order.amount_minor || created.currency !== order.currency) throw new Error("Checkout amount could not be verified.");
      const result = await db.from("razorpay_orders").update({ provider_order_id: created.id }).eq("id", order.id).select("*").single();
      if (result.error || !result.data) throw result.error ?? new Error("Checkout could not be saved.");
      order = result.data;
    }
    return { orderId: order.id, providerOrderId: order.provider_order_id, amount: order.amount_minor, currency: order.currency, keyId: config.keyId };
  });
export const verifyProjectPayment = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ orderId: z.string().uuid(), paymentId: z.string().min(1).max(100), signature: z.string().regex(/^[a-f0-9]{64}$/i) }).parse(i))
  .handler(async ({ data, context }) => {
    const { data: owned, error } = await context.supabase.from("razorpay_orders").select("id,provider_order_id").eq("id", data.orderId).eq("user_id", context.userId).maybeSingle();
    if (error || !owned?.provider_order_id) throw new Error("Order not found.");
    const { confirmOrder, verifyOrderPaymentSignature } = await import("@/lib/razorpay.server");
    if (!verifyOrderPaymentSignature(owned.provider_order_id, data.paymentId, data.signature)) throw new Error("Payment signature could not be verified.");
    return confirmOrder(owned.id, undefined, data.paymentId);
  });

export const startOneTimePlanCheckout = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ plan: z.enum(["starter", "student", "professional"]) }).parse(i))
  .handler(async ({ data, context }) => {
    const { razorpayConfig, razorpay, adminDb } = await import("@/lib/razorpay.server");
    const config = razorpayConfig();
    const country = visitorCountryFromHeaders(getRequest().headers);
    const currency = country === "IN" ? "INR" : "USD";
    const db = await adminDb();
    const { data: current, error: currentError } = await context.supabase.from("subscriptions").select("plan,status,environment,payment_provider,provider_subscription_id,current_period_end").eq("user_id", context.userId).eq("environment", config.environment);
    if (currentError) throw currentError;
    if (planInUse(current ?? [], config.environment)) throw new Error("Your current plan is active. Wait for it to end before buying another month.");
    const { data: configuredPrice, error: priceError } = await db.from("subscription_plan_prices").select("inr_price_minor,usd_price_minor").eq("plan_id", data.plan).single();
    if (priceError || !configuredPrice) throw priceError ?? new Error("This plan is not available.");
    const amount = currency === "INR" ? configuredPrice.inr_price_minor : configuredPrice.usd_price_minor;
    if (!Number.isSafeInteger(amount) || amount < 100 || amount > 10_000_000) throw new Error("This plan price is not supported.");
    const { data: orderRow, error: insertError } = await db.from("razorpay_plan_orders").insert({
      user_id: context.userId, plan_id: data.plan, environment: config.environment, amount_minor: amount, currency,
    }).select("id").single();
    if (insertError || !orderRow) throw insertError ?? new Error("Checkout could not be prepared.");
    const created = z.object({ id: z.string(), amount: z.number(), currency: z.string() }).parse(await razorpay("orders", {
      method: "POST", body: { amount, currency, receipt: orderRow.id, notes: { purpose: "monthly_plan_access", orderId: orderRow.id, userId: context.userId } },
    }));
    if (created.amount !== amount || created.currency !== currency) throw new Error("Checkout amount could not be verified.");
    const { error: saveError } = await db.from("razorpay_plan_orders").update({ provider_order_id: created.id }).eq("id", orderRow.id);
    if (saveError) throw saveError;
    return { orderId: orderRow.id, providerOrderId: created.id, amount, currency, keyId: config.keyId };
  });
export const verifyOneTimePlanPayment = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ orderId: z.string().uuid(), paymentId: z.string().min(1).max(100), signature: z.string().regex(/^[a-f0-9]{64}$/i) }).parse(i))
  .handler(async ({ data, context }) => {
    const { data: owned, error } = await context.supabase.from("razorpay_plan_orders").select("id,provider_order_id").eq("id", data.orderId).eq("user_id", context.userId).maybeSingle();
    if (error || !owned?.provider_order_id) throw new Error("Order not found.");
    const { confirmOneTimePlanOrder, verifyOrderPaymentSignature } = await import("@/lib/razorpay.server");
    if (!verifyOrderPaymentSignature(owned.provider_order_id, data.paymentId, data.signature)) throw new Error("Payment signature could not be verified.");
    const result = await confirmOneTimePlanOrder(owned.id);
    return { active: result.paid, subscriptionId: result.subscriptionId };
  });

export const startPlanCheckout = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ plan: z.enum(["starter", "student", "professional"]) }).parse(i))
  .handler(async ({ data, context }) => {
    const { razorpayConfig, razorpay, getOrCreatePlan, replaceMissingRazorpayPlan, isInvalidRazorpayId, adminDb, syncSubscription } = await import("@/lib/razorpay.server");
    const config = razorpayConfig();
    const country = visitorCountryFromHeaders(getRequest().headers);
    const currency = country === "IN" ? "INR" : "USD";
    const db = await adminDb();
    const leaseUntil = new Date(Date.now() + 60000).toISOString();
    const lease = await db.rpc("acquire_razorpay_checkout", { _user_id: context.userId, _environment: config.environment, _lease_until: leaseUntil });
    if (lease.error || !lease.data) throw new Error("Checkout is being prepared. Please try again shortly.");
    try {

    const { data: subscriptions, error } = await context.supabase.from("subscriptions").select("*").eq("user_id", context.userId).eq("environment", config.environment).order("created_at", { ascending: false });
    if (error) throw error;
    for (const sub of subscriptions ?? []) {
      if (sub.payment_provider === "razorpay" && sub.provider_subscription_id && ["created", "authenticated", "active", "past_due"].includes(sub.status)) await syncSubscription(sub.provider_subscription_id);
    }
    const { data: refreshed, error: readError } = await context.supabase.from("subscriptions").select("*").eq("user_id", context.userId).eq("environment", config.environment).order("created_at", { ascending: false });
    if (readError) throw readError;
    if (refreshed?.some(s => s.payment_provider !== "legacy" && givesPlan(s, config.environment) && !s.cancel_at_period_end)) throw new Error("Use Change plan or cancel your current plan before subscribing again.");
    let planId = await getOrCreatePlan(data.plan, currency);
    const existing = refreshed?.find(s => s.payment_provider === "razorpay" && s.provider_plan_id === planId && ["created", "authenticated"].includes(s.status));
    if (existing?.provider_subscription_id) return { keyId: config.keyId, subscriptionId: existing.provider_subscription_id };
    const createSubscription = (providerPlanId: string) => razorpay("subscriptions", { method: "POST", body: { plan_id: providerPlanId, total_count: 120, customer_notify: 1, notes: { userId: context.userId } } });
    let created: { id: string };
    try {
      created = z.object({ id: z.string() }).parse(await createSubscription(planId));
    } catch (error) {
      if (!isInvalidRazorpayId(error)) throw error;
      planId = await replaceMissingRazorpayPlan(data.plan, planId, currency);
      created = z.object({ id: z.string() }).parse(await createSubscription(planId));
    }
    const { data: savedPrice, error: priceError } = await db.from("subscription_plan_prices").select("inr_price_minor,usd_price_minor").eq("plan_id", data.plan).maybeSingle();
    if (priceError) throw priceError;
    const plan = getPlan(data.plan);
    const amount = savedPrice ? (currency === "INR" ? savedPrice.inr_price_minor : savedPrice.usd_price_minor) : Math.round(((currency === "USD" ? plan.usdPrice : plan.inrPrice) ?? plan.inrPrice) * 100);
    const { error: saveError } = await db.from("subscriptions").insert({ user_id: context.userId, payment_provider: "razorpay", provider_subscription_id: created.id, provider_plan_id: planId, plan: data.plan, status: "created", amount_cents: amount, currency, environment: config.environment });
    if (saveError) throw saveError;
    return { keyId: config.keyId, subscriptionId: created.id };
    } finally {
      const release = await db.from("razorpay_subscription_checkouts").delete().eq("user_id", context.userId).eq("environment", config.environment).eq("lease_until", leaseUntil);
      if (release.error) console.error("Checkout coordination could not be released", release.error);
    }
  });
export const verifyPlanPayment = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ subscriptionId: z.string().min(1).max(100), paymentId: z.string().min(1).max(100), signature: z.string().regex(/^[a-f0-9]{64}$/i) }).parse(i))
  .handler(async ({ data, context }) => {
    const { data: owned, error } = await context.supabase.from("subscriptions").select("id,provider_subscription_id").eq("provider_subscription_id", data.subscriptionId).eq("payment_provider", "razorpay").eq("user_id", context.userId).maybeSingle();
    if (error || !owned) throw new Error("Subscription not found.");
    const { syncSubscription, verifySubscriptionPaymentSignature } = await import("@/lib/razorpay.server");
    if (!verifySubscriptionPaymentSignature(owned.provider_subscription_id!, data.paymentId, data.signature)) throw new Error("Payment signature could not be verified.");
    const sub = await syncSubscription(data.subscriptionId);
    return { active: Boolean(sub && ["active", "pending"].includes(sub.status) && sub.paid_count > 0) };
  });
