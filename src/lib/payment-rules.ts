import { z } from "zod";

export const moneySchema = z.number().int().min(100).max(10_000_000);
export const paidOrderSchema = z.object({
  id: z.string(), status: z.string(), amount: z.number().int(),
  amount_paid: z.number().int(), currency: z.string(),
});
export function isFullyPaid(order: z.infer<typeof paidOrderSchema>, amount: number, currency: string) {
  return order.status === "paid" && order.amount === amount && order.amount_paid === amount && order.currency === currency;
}
export function subscriptionHasAccess(status: string, periodEnd: string | null, now = Date.now()) {
  return ["active", "past_due", "canceled", "completed", "expired", "trialing"].includes(status)
    && Boolean(periodEnd && Date.parse(periodEnd) > now);
}
export function cancellationAtCycleEnd(status: string) {
  return !["created", "authenticated"].includes(status);
}
