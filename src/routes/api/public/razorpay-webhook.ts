import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
const eventSchema = z.object({ event: z.string().max(100), payload: z.object({ payment: z.object({ entity: z.object({ order_id: z.string().max(100).nullable().optional() }) }).optional(), order: z.object({ entity: z.object({ id: z.string().max(100) }) }).optional(), subscription: z.object({ entity: z.object({ id: z.string().max(100) }) }).optional() }) });
export const Route = createFileRoute("/api/public/razorpay-webhook")({
  server: { handlers: { POST: async ({ request }) => {
    if (Number(request.headers.get("content-length") ?? 0) > 100000) return new Response("Too large", { status: 413 });
    const body = await request.text();
    if (body.length > 100000) return new Response("Too large", { status: 413 });
    let parsed;
    try { parsed = eventSchema.parse(JSON.parse(body)); } catch { return new Response("Invalid event", { status: 400 }); }
    const deadline = Date.now() + 4000;
    try {
      // The event is only a lookup hint, never proof: every update uses a fresh
      // authenticated read from Razorpay for an already-stored app order.
      const { adminDb, confirmOrder, syncSubscription } = await import("@/lib/razorpay.server");
      const db = await adminDb();
      const subId = parsed.payload.subscription?.entity.id;
      if (subId && parsed.event.startsWith("subscription.")) {
        await syncSubscription(subId, deadline);
      } else {
        const id = parsed.payload.payment?.entity.order_id ?? parsed.payload.order?.entity.id;
        if (id) {
          const { data: order, error } = await db.from("razorpay_orders").select("id").eq("provider_order_id", id).maybeSingle();
          if (error) throw error;
          if (order) await confirmOrder(order.id, deadline);
        }
      }
      return Response.json({ received: true });
    } catch (error) {
      console.error("Razorpay webhook verification failed", error);
      return new Response("Payment verification temporarily unavailable", { status: 503 });
    }
  } } },
});
