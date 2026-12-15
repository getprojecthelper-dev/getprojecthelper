import { beforeEach, describe, expect, it, vi } from "vitest";

const { from, razorpay } = vi.hoisted(() => ({ from: vi.fn(), razorpay: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = { middleware: () => builder, inputValidator: () => builder, handler: (handler: unknown) => handler };
    return builder;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from } }));
vi.mock("@/lib/razorpay.server", () => ({ configuredRazorpayEnvironment: () => "live", razorpay }));

import { adminRemoveSubscription } from "./admin.functions";

const remove = adminRemoveSubscription as unknown as (input: { data: { userId: string }; context: { userId: string; supabase: unknown } }) => Promise<{ removed: number }>;

beforeEach(() => vi.clearAllMocks());

describe("server-only admin subscription removal", () => {
  it("denies non-admins before accessing privileged subscription records", async () => {
    await expect(remove({ data: { userId: "target" }, context: { userId: "caller", supabase: { rpc: vi.fn().mockResolvedValue({ data: false }) } } }))
      .rejects.toThrow("Forbidden");
    expect(from).not.toHaveBeenCalled();
    expect(razorpay).not.toHaveBeenCalled();
  });

  it("preserves authorized removal after Razorpay confirms cancellation", async () => {
    const eq = vi.fn().mockResolvedValue({ data: [{ id: "subscription", status: "active", environment: "live", payment_provider: "razorpay", provider_subscription_id: "sub_live" }], error: null });
    const update = vi.fn().mockReturnValue({ eq });
    from.mockReturnValue({ select: vi.fn().mockReturnValue({ eq }), update });
    razorpay.mockResolvedValue({ status: "cancelled" });
    expect(await remove({ data: { userId: "target" }, context: { userId: "admin", supabase: { rpc: vi.fn().mockResolvedValue({ data: true }) } } })).toEqual({ removed: 1 });
    expect(razorpay).toHaveBeenCalledWith("subscriptions/sub_live/cancel", { method: "POST", body: { cancel_at_cycle_end: 0 } });
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ status: "canceled", cancel_at_period_end: false }));
    expect(razorpay.mock.invocationCallOrder[0]).toBeLessThan(update.mock.invocationCallOrder[0]!);
  });

  it("does not change the stored plan when Razorpay rejects cancellation", async () => {
    const eq = vi.fn().mockResolvedValue({ data: [{ id: "subscription", status: "active", environment: "live", payment_provider: "razorpay", provider_subscription_id: "sub_live" }], error: null });
    const update = vi.fn();
    from.mockReturnValue({ select: vi.fn().mockReturnValue({ eq }), update });
    razorpay.mockRejectedValue(new Error("Provider unavailable"));
    await expect(remove({ data: { userId: "target" }, context: { userId: "admin", supabase: { rpc: vi.fn().mockResolvedValue({ data: true }) } } }))
      .rejects.toThrow("Razorpay could not cancel this plan");
    expect(update).not.toHaveBeenCalled();
  });
});