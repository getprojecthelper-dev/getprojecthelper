import { beforeEach, describe, expect, it, vi } from "vitest";
const { confirmOrder, razorpayConfig } = vi.hoisted(() => ({ confirmOrder: vi.fn(), razorpayConfig: vi.fn(() => ({ environment: "sandbox", keyId: "public-test" })) }));
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => ({ middleware: () => ({ inputValidator: () => ({ handler: (handler: unknown) => handler }) }) }) }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/razorpay.server", () => ({ confirmOrder, razorpayConfig }));
import { getProjectPurchase } from "./premade.functions";
const handler = getProjectPurchase as unknown as (i: { data: { id: string; environment: string }; context: { userId: string; supabase: unknown } }) => Promise<{ owned: boolean; projectId: string | null }>;
beforeEach(() => vi.clearAllMocks());
describe("purchase recovery", () => {
  it("rechecks pending orders and reads only the signed-in owner's purchases in the connected mode", async () => {
    const pending = { select: vi.fn(), eq: vi.fn(), then: vi.fn() };
    pending.select.mockReturnValue(pending); pending.eq.mockReturnValue(pending);
    pending.then.mockImplementation((resolve) => resolve({ data: [{ id: "pending-order" }], error: null }));
    const purchases = { select: vi.fn(), eq: vi.fn(), maybeSingle: vi.fn() };
    purchases.select.mockReturnValue(purchases); purchases.eq.mockReturnValue(purchases);
    purchases.maybeSingle.mockResolvedValue({ data: { project_id: "workspace" }, error: null });
    const supabase = { from: vi.fn((table: string) => table === "razorpay_orders" ? pending : purchases) };
    expect(await handler({ data: { id: "listing", environment: "live" }, context: { userId: "owner", supabase } })).toEqual({ owned: true, projectId: "workspace" });
    expect(confirmOrder).toHaveBeenCalledWith("pending-order");
    expect(pending.eq).toHaveBeenCalledWith("user_id", "owner");
    expect(purchases.eq).toHaveBeenCalledWith("user_id", "owner");
    expect(purchases.eq).toHaveBeenCalledWith("environment", "sandbox");
  });
});
