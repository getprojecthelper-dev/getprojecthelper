import { beforeEach, describe, expect, it, vi } from "vitest";

const { confirmOrder, configuredRazorpayEnvironment } = vi.hoisted(() => ({
  confirmOrder: vi.fn(),
  configuredRazorpayEnvironment: vi.fn((): "sandbox" | "live" | null => "sandbox"),
}));
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => ({ middleware: () => ({ inputValidator: () => ({ handler: (handler: unknown) => handler }) }) }) }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/razorpay.server", () => ({ confirmOrder, configuredRazorpayEnvironment }));

import { getProjectPurchase, listProjectPurchases } from "./premade.functions";

type Context = { userId: string; supabase: unknown };
const getHandler = getProjectPurchase as unknown as (i: { data: { id: string; environment: "sandbox" | "live" }; context: Context }) => Promise<{ owned: boolean; projectId: string | null }>;
const listHandler = listProjectPurchases as unknown as (i: { data: { environment: "sandbox" | "live" }; context: Context }) => Promise<unknown[]>;

function pendingQuery() {
  const query = { select: vi.fn(), eq: vi.fn(), then: vi.fn() };
  query.select.mockReturnValue(query);
  query.eq.mockReturnValue(query);
  query.then.mockImplementation((resolve) => resolve({ data: [{ id: "pending-order" }], error: null }));
  return query;
}

function singlePurchaseQuery() {
  const query = { select: vi.fn(), eq: vi.fn(), maybeSingle: vi.fn() };
  query.select.mockReturnValue(query);
  query.eq.mockReturnValue(query);
  query.maybeSingle.mockResolvedValue({ data: { project_id: "workspace" }, error: null });
  return query;
}

beforeEach(() => {
  vi.clearAllMocks();
  configuredRazorpayEnvironment.mockReturnValue("sandbox");
});

describe("purchase reads", () => {
  it("rechecks pending orders and reads only the signed-in owner's purchases in the connected mode", async () => {
    const pending = pendingQuery();
    const purchases = singlePurchaseQuery();
    const supabase = { from: vi.fn((table: string) => table === "razorpay_orders" ? pending : purchases) };

    expect(await getHandler({ data: { id: "listing", environment: "sandbox" }, context: { userId: "owner", supabase } })).toEqual({ owned: true, projectId: "workspace" });
    expect(confirmOrder).toHaveBeenCalledWith("pending-order");
    expect(pending.eq).toHaveBeenCalledWith("user_id", "owner");
    expect(purchases.eq).toHaveBeenCalledWith("user_id", "owner");
    expect(purchases.eq).toHaveBeenCalledWith("environment", "sandbox");
    expect(purchases.eq).toHaveBeenCalledWith("status", "completed");
  });

  it("returns an existing completed purchase without Razorpay keys and does not reconcile pending orders", async () => {
    configuredRazorpayEnvironment.mockReturnValue(null);
    const purchases = singlePurchaseQuery();
    const supabase = { from: vi.fn(() => purchases) };

    expect(await getHandler({ data: { id: "listing", environment: "live" }, context: { userId: "owner", supabase } })).toEqual({ owned: true, projectId: "workspace" });
    expect(confirmOrder).not.toHaveBeenCalled();
    expect(supabase.from).toHaveBeenCalledTimes(1);
    expect(supabase.from).toHaveBeenCalledWith("project_purchases");
    expect(purchases.eq).toHaveBeenCalledWith("environment", "live");
    expect(purchases.eq).toHaveBeenCalledWith("user_id", "owner");
    expect(purchases.eq).toHaveBeenCalledWith("status", "completed");
  });

  it("lists only completed purchases belonging to the signed-in owner without Razorpay keys", async () => {
    configuredRazorpayEnvironment.mockReturnValue(null);
    const purchases = { select: vi.fn(), eq: vi.fn(), then: vi.fn() };
    purchases.select.mockReturnValue(purchases);
    purchases.eq.mockReturnValue(purchases);
    purchases.then.mockImplementation((resolve) => resolve({ data: [{ catalog_project_id: "listing", project_id: "workspace" }], error: null }));
    const supabase = { from: vi.fn(() => purchases) };

    expect(await listHandler({ data: { environment: "sandbox" }, context: { userId: "owner", supabase } })).toEqual([{ catalog_project_id: "listing", project_id: "workspace" }]);
    expect(confirmOrder).not.toHaveBeenCalled();
    expect(purchases.eq).toHaveBeenCalledWith("environment", "sandbox");
    expect(purchases.eq).toHaveBeenCalledWith("user_id", "owner");
    expect(purchases.eq).toHaveBeenCalledWith("status", "completed");
  });
});
