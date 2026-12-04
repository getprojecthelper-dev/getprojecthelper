import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
const { db, from, rpc } = vi.hoisted(() => { const from = vi.fn(), rpc = vi.fn(); return { from, rpc, db: { from, rpc } }; });
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: db }));
import { confirmOrder, configuredRazorpayEnvironment, paymentEnvironment, razorpayConfig, syncSubscription } from "./razorpay.server";
const stored = { id: "app-order", user_id: "owner", provider_order_id: "order_test", status: "pending", amount_minor: 19900, currency: "INR", environment: "sandbox", project_id: null, listing_snapshot: { title: "Project", description: "Description", domain: "software" } };
function query(row: unknown) {
  const q = { select: vi.fn(), eq: vi.fn(), maybeSingle: vi.fn() };
  q.select.mockReturnValue(q); q.eq.mockReturnValue(q); q.maybeSingle.mockResolvedValue({ data: row, error: null });
  return q;
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("RAZORPAY_CONNECTION_KEY_ID", "rzp_test_test"); vi.stubEnv("RAZORPAY_CONNECTION_KEY", "test"); vi.stubEnv("LOVABLE_API_KEY", "test");
  from.mockReturnValue(query(stored)); rpc.mockResolvedValue({ data: "workspace", error: null });
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("read-only payment environment", () => {
  it("selects stored live records without credentials while keeping checkout closed", () => {
    vi.stubEnv("RAZORPAY_CONNECTION_KEY_ID", "rzp_live_test");
    vi.stubEnv("RAZORPAY_CONNECTION_KEY", "");
    vi.stubEnv("LOVABLE_API_KEY", "");
    expect(paymentEnvironment()).toBe("live");
    expect(configuredRazorpayEnvironment()).toBeNull();
    expect(() => razorpayConfig()).toThrow("Payments are not set up yet.");
  });
});

describe("provider-confirmed payment fulfillment", () => {
  it("never fulfills an attempted unpaid order", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(Response.json({ id: "order_test", status: "attempted", amount: 19900, amount_paid: 0, currency: "INR" })).mockResolvedValueOnce(Response.json({ items: [] }));
    vi.stubGlobal("fetch", fetcher);
    expect(await confirmOrder("app-order")).toEqual({ paid: false, projectId: null });
    expect(rpc).not.toHaveBeenCalled();
  });
  it("fulfills a paid order only after finding its captured payment", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json({ id: "order_test", status: "paid", amount: 19900, amount_paid: 19900, currency: "INR" })).mockResolvedValueOnce(Response.json({ items: [{ id: "pay_test", order_id: "order_test", status: "captured", amount: 19900, currency: "INR" }] })));
    expect(await confirmOrder("app-order")).toEqual({ paid: true, projectId: "workspace" });
    expect(rpc).toHaveBeenCalledWith("fulfill_razorpay_order", expect.objectContaining({ _id: "app-order", _payment_id: "pay_test" }));
  });
  it("rejects mismatched totals without granting a workspace", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ id: "order_test", status: "paid", amount: 100, amount_paid: 100, currency: "INR" })));
    await expect(confirmOrder("app-order")).rejects.toThrow("Payment amount could not be verified.");
    expect(rpc).not.toHaveBeenCalled();
  });
  it("reuses an already paid workspace without calling Razorpay or fulfilling again", async () => {
    from.mockReturnValue(query({ ...stored, status: "paid", project_id: "workspace" }));
    const fetcher = vi.fn(); vi.stubGlobal("fetch", fetcher);
    expect(await confirmOrder("app-order")).toEqual({ paid: true, projectId: "workspace" });
    expect(fetcher).not.toHaveBeenCalled(); expect(rpc).not.toHaveBeenCalled();
  });
  it("captures only the stored amount for an authorized payment", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(Response.json({ id: "order_test", status: "attempted", amount: 19900, amount_paid: 0, currency: "INR" })).mockResolvedValueOnce(Response.json({ items: [{ id: "pay_test", order_id: "order_test", status: "authorized", amount: 19900, currency: "INR" }] })).mockResolvedValueOnce(Response.json({ id: "pay_test", status: "captured", amount: 19900, currency: "INR" }));
    vi.stubGlobal("fetch", fetcher);
    expect((await confirmOrder("app-order")).paid).toBe(true);
    expect(fetcher).toHaveBeenNthCalledWith(3, expect.stringContaining("payments/pay_test/capture"), expect.objectContaining({ method: "POST", body: JSON.stringify({ amount: 19900, currency: "INR" }) }));
  });
});


describe("subscription credit settlement", () => {
  it("uses the stored plan allowance and verified paid cycle, not a client-supplied tier", async () => {
    const subQuery = query({ id: "stored-sub", environment: "sandbox" });
    const planQuery = { select: vi.fn(), eq: vi.fn(), single: vi.fn() };
    planQuery.select.mockReturnValue(planQuery); planQuery.eq.mockReturnValue(planQuery);
    planQuery.single.mockResolvedValue({ data: { tier: "student" }, error: null });
    from.mockImplementation((table: string) => table === "subscriptions" ? subQuery : planQuery);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ id: "sub_test", plan_id: "plan_student", status: "active", current_start: 1796378400, current_end: 1799056800, paid_count: 1 })));
    await syncSubscription("sub_test");
    expect(planQuery.eq).toHaveBeenCalledWith("id", "plan_student");
    expect(rpc).toHaveBeenCalledWith("sync_razorpay_subscription_v2", expect.objectContaining({ _id: "sub_test", _paid_count: 1, _credits: 1000, _status: "active" }));
  });
});
