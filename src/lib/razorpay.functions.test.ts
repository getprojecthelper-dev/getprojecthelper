import { beforeEach, describe, expect, it, vi } from "vitest";
const { razorpay, confirmOrder, adminDb, razorpayConfig } = vi.hoisted(() => ({ razorpay: vi.fn(), confirmOrder: vi.fn(), adminDb: vi.fn(), razorpayConfig: vi.fn(() => ({ environment: "sandbox", keyId: "public-test" })) }));
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => { const builder = { middleware: () => builder, inputValidator: () => builder, handler: (handler: unknown) => handler }; return builder; } }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/razorpay.server", () => ({ razorpayConfig, razorpay, confirmOrder, adminDb }));
import { startProjectCheckout, verifyProjectPayment } from "./razorpay.functions";
function query(row: unknown) { const q = { select: vi.fn(), eq: vi.fn(), maybeSingle: vi.fn() }; q.select.mockReturnValue(q); q.eq.mockReturnValue(q); q.maybeSingle.mockResolvedValue({ data: row, error: null }); return q; }
const start = startProjectCheckout as unknown as (i: { data: { listingId: string }; context: { userId: string; supabase: unknown } }) => Promise<unknown>;
const verify = verifyProjectPayment as unknown as (i: { data: { orderId: string }; context: { userId: string; supabase: unknown } }) => Promise<unknown>;
beforeEach(() => {
  vi.clearAllMocks();
  razorpayConfig.mockReturnValue({ environment: "sandbox", keyId: "public-test" });
});
describe("checkout authorization", () => {
  it("keeps checkout closed when Razorpay is not configured", async () => {
    razorpayConfig.mockImplementation(() => { throw new Error("Payments are not set up yet."); });
    const from = vi.fn();
    await expect(start({ data: { listingId: "listing" }, context: { userId: "owner", supabase: { from } } })).rejects.toThrow("Payments are not set up yet");
    expect(from).not.toHaveBeenCalled();
    expect(razorpay).not.toHaveBeenCalled();
    expect(adminDb).not.toHaveBeenCalled();
  });
  it("keeps the locked project store closed without creating a Razorpay order", async () => {
    const q = query({ premade_enabled: false });
    await expect(start({ data: { listingId: "listing" }, context: { userId: "owner", supabase: { from: () => q } } })).rejects.toThrow("launching soon");
    expect(razorpay).not.toHaveBeenCalled(); expect(adminDb).not.toHaveBeenCalled();
  });
  it("rejects unavailable listings before creating an order", async () => {
    const setting = query({ premade_enabled: true }), listing = query(null);
    await expect(start({ data: { listingId: "listing" }, context: { userId: "owner", supabase: { from: (table: string) => table === "site_availability" ? setting : listing } } })).rejects.toThrow("not available");
    expect(listing.eq).toHaveBeenCalledWith("is_live", true);
    expect(listing.eq).toHaveBeenCalledWith("is_available", true);
    expect(listing.eq).toHaveBeenCalledWith("environment", "sandbox");
    expect(razorpay).not.toHaveBeenCalled();
  });
  it("does not verify an order belonging to another account", async () => {
    const q = query(null);
    await expect(verify({ data: { orderId: "other-order" }, context: { userId: "owner", supabase: { from: () => q } } })).rejects.toThrow("Order not found");
    expect(q.eq).toHaveBeenCalledWith("user_id", "owner"); expect(confirmOrder).not.toHaveBeenCalled();
  });
});
