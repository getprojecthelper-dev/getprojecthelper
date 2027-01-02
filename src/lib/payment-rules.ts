import { z } from "zod";
import { getPlan } from "@/lib/plans";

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
interface PlanRow {
  plan: string;
  status: string;
  environment: string;
  payment_provider: string;
  provider_subscription_id: string | null;
  current_period_end: string | null;
}
const PLAN_STATUSES: Record<string, string[]> = {
  razorpay: ["active", "past_due", "canceled", "completed", "expired"],
  razorpay_one_time: ["active"],
  legacy: ["active", "trialing", "past_due", "canceled"],
};
/** Whether this row gives its plan right now. current_plan() in the database follows the same rule. */
export function givesPlan(row: PlanRow, environment: string, now = Date.now()) {
  const linked = Boolean(row.provider_subscription_id);
  return row.environment === environment
    && Boolean(PLAN_STATUSES[row.payment_provider]?.includes(row.status))
    && (row.payment_provider === "legacy" || linked === (row.payment_provider === "razorpay"))
    && subscriptionHasAccess(row.status, row.current_period_end, now);
}
/** The plan in use: the largest one the account has access to. */
export function planInUse<T extends PlanRow>(rows: T[], environment: string, now = Date.now()): T | undefined {
  return rows.filter(row => givesPlan(row, environment, now))
    .sort((a, b) => getPlan(b.plan).projectLimit - getPlan(a.plan).projectLimit)[0];
}
export function cancellationAtCycleEnd(status: string) {
  return !["created", "authenticated"].includes(status);
}
