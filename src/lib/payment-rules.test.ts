import { describe, expect, it } from "vitest";
import { moneySchema, isFullyPaid, subscriptionHasAccess, cancellationAtCycleEnd } from "./payment-rules";

describe("Razorpay payment rules", () => {
  it("requires at least 100 paise and integer prices", () => {
    expect(moneySchema.parse(100)).toBe(100);
    expect(moneySchema.safeParse(99).success).toBe(false);
    expect(moneySchema.safeParse(100.5).success).toBe(false);
  });
  it("requires paid status and exactly the stored amount and currency", () => {
    const order = { id: "order_test", status: "paid", amount: 19900, amount_paid: 19900, currency: "INR" };
    expect(isFullyPaid(order, 19900, "INR")).toBe(true);
    expect(isFullyPaid({ ...order, status: "attempted" }, 19900, "INR")).toBe(false);
    expect(isFullyPaid({ ...order, amount_paid: 100 }, 19900, "INR")).toBe(false);
    expect(isFullyPaid(order, 39900, "INR")).toBe(false);
    expect(isFullyPaid(order, 19900, "USD")).toBe(false);
  });
  it("retains canceled access only until the paid period ends", () => {
    const now = Date.parse("2026-12-04T10:00:00Z");
    expect(subscriptionHasAccess("canceled", "2027-01-04T10:00:00Z", now)).toBe(true);
    expect(subscriptionHasAccess("canceled", "2026-12-04T10:00:00Z", now)).toBe(false);
    expect(subscriptionHasAccess("halted", "2027-01-04T10:00:00Z", now)).toBe(false);
    expect(subscriptionHasAccess("authenticated", "2027-01-04T10:00:00Z", now)).toBe(false);
  });
  it("cancels uncharged mandates immediately and active plans at cycle end", () => {
    expect(cancellationAtCycleEnd("created")).toBe(false);
    expect(cancellationAtCycleEnd("authenticated")).toBe(false);
    expect(cancellationAtCycleEnd("active")).toBe(true);
  });
});
