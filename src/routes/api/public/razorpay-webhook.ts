import { createHmac, timingSafeEqual } from "node:crypto";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const eventSchema = z.object({
  event: z.string().max(100),
  payload: z.object({
    payment: z.object({ entity: z.object({ order_id: z.string().max(100).nullable().optional() }) }).optional(),
    order: z.object({ entity: z.object({ id: z.string().max(100) }) }).optional(),
    subscription: z.object({ entity: z.object({ id: z.string().max(100) }) }).optional(),
    dispute: z.object({ entity: z.object({ id: z.string().max(100) }) }).optional(),
  }),
});
function isValidWebhookSignature(body: Buffer, signature: string) {
  const secret = process.env["RAZORPAY_WEBHOOK_SECRET"];
  if (!secret || !/^[a-f0-9]{64}$/i.test(signature)) return false;
  const expected = createHmac("sha256", secret).update(body).digest();
  const actual = Buffer.from(signature, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
export const Route = createFileRoute("/api/public/razorpay-webhook")({
  server: { handlers: { POST: async ({ request }) => {
    if (Number(request.headers.get("content-length") ?? 0) > 100000) return new Response("Too large", { status: 413 });
    const body = Buffer.from(await request.arrayBuffer());
    if (body.length > 100000) return new Response("Too large", { status: 413 });
    const signature = request.headers.get("x-razorpay-signature") ?? "";
    if (!process.env["RAZORPAY_WEBHOOK_SECRET"]) return new Response("Webhook verification is not configured", { status: 503 });
    if (!isValidWebhookSignature(body, signature)) return new Response("Invalid webhook signature", { status: 401 });
    let parsed;
    try { parsed = eventSchema.parse(JSON.parse(body.toString("utf8"))); } catch { return new Response("Invalid event", { status: 400 }); }
    const deadline = Date.now() + 4000;
    try {
      // The signed event is a lookup hint only. Granting access still requires
      // an authenticated Razorpay API read and exact amount/currency/payment checks.
      const { adminDb, confirmOrder, confirmOneTimePlanOrder, revokeRefundedPlanOrder, syncSubscription } = await import("@/lib/razorpay.server");
      const db = await adminDb();
      const subId = parsed.payload.subscription?.entity.id;
      if (subId && parsed.event.startsWith("subscription.")) {
        await syncSubscription(subId, deadline);
      } else {
        const id = parsed.payload.payment?.entity.order_id ?? parsed.payload.order?.entity.id;
        if (id) {
          const { data: projectOrder, error: projectError } = await db.from("razorpay_orders").select("id").eq("provider_order_id", id).maybeSingle();
          if (projectError) throw projectError;
          if (projectOrder) await confirmOrder(projectOrder.id, deadline);
          else {
            const { data: planOrder, error: planError } = await db.from("razorpay_plan_orders").select("id").eq("provider_order_id", id).maybeSingle();
            if (planError) throw planError;
            if (planOrder) {
              const returned = parsed.event.startsWith("refund.") || parsed.event === "payment.refunded" || parsed.event.startsWith("payment.dispute.");
              if (returned) await revokeRefundedPlanOrder(planOrder.id, deadline, parsed.payload.dispute?.entity.id);
              else await confirmOneTimePlanOrder(planOrder.id, deadline);
            }
          }
        }
      }
      return Response.json({ received: true });
    } catch (error) {
      console.error("Razorpay webhook verification failed", error);
      return new Response("Payment verification temporarily unavailable", { status: 503 });
    }
  } } },
});
