import { beforeEach, describe, expect, it, vi } from "vitest";

const { configuredRazorpayEnvironment, syncSubscription } = vi.hoisted(() => ({
  configuredRazorpayEnvironment: vi.fn((): "sandbox" | "live" | null => null),
  syncSubscription: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => { const b = { middleware: () => b, inputValidator: () => b, handler: (handler: unknown) => handler }; return b; } }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/razorpay.server", () => ({ configuredRazorpayEnvironment, syncSubscription, paymentEnvironment: () => "live", rememberPaymentMode: async () => {} }));

import { getMyPlan } from "./plans.functions";

const handler = getMyPlan as unknown as (i: { context: { userId: string; supabase: unknown } }) => Promise<{ plan: string; status: string | null; provider: string | null }>;

beforeEach(() => {
  vi.clearAllMocks();
  configuredRazorpayEnvironment.mockReturnValue(null);
});

describe("plan reads", () => {
  it("shows the signed-in user's stored active plan without Razorpay keys", async () => {
    const row = {
      plan: "starter",
      status: "active",
      environment: "live",
      current_period_end: "2099-01-01T00:00:00.000Z",
      cancel_at_period_end: false,
      payment_provider: "razorpay",
      provider_subscription_id: "sub_123",
    };
    const query = { select: vi.fn(), eq: vi.fn(), order: vi.fn() };
    query.select.mockReturnValue(query);
    query.eq.mockReturnValue(query);
    query.order.mockResolvedValue({ data: [row], error: null });
    const supabase = { from: vi.fn(() => query) };

    expect(await handler({ context: { userId: "owner", supabase } })).toMatchObject({ plan: "starter", status: "active", provider: "razorpay" });
    expect(syncSubscription).not.toHaveBeenCalled();
    expect(query.eq).toHaveBeenCalledWith("user_id", "owner");
    expect(query.eq).toHaveBeenCalledWith("environment", "live");
  });
});
