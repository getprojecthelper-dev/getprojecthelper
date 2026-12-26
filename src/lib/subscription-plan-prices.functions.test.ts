import { beforeEach, describe, expect, it, vi } from "vitest";

const { from, rpc } = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = { middleware: () => builder, inputValidator: () => builder, handler: (handler: unknown) => handler };
    return builder;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from, rpc } }));

import { decideSubscriptionPriceRequest, saveSubscriptionPlanPrice } from "./subscription-plan-prices.functions";

type Context = { userId: string; supabase: unknown };
const save = saveSubscriptionPlanPrice as unknown as (input: { data: { planId: string; inrPrice: number; usdPrice: number }; context: Context }) => Promise<{ pending: boolean }>;
const decide = decideSubscriptionPriceRequest as unknown as (input: { data: { id: string; approve: boolean }; context: Context }) => Promise<{ ok: boolean }>;
const admin = (userId: string): Context => ({ userId, supabase: { rpc: vi.fn().mockResolvedValue({ data: true }) } });

/** A chainable query that resolves to `row` wherever the code awaits it. */
function table(row: unknown) {
  const result = { data: row, error: null };
  const query = {
    select: vi.fn(), eq: vi.fn(), update: vi.fn(), insert: vi.fn().mockResolvedValue(result), upsert: vi.fn().mockResolvedValue(result),
    maybeSingle: vi.fn().mockResolvedValue(result),
    then: (resolve: (value: typeof result) => unknown) => resolve(result),
  };
  query.select.mockReturnValue(query);
  query.eq.mockReturnValue(query);
  query.update.mockReturnValue(query);
  return query;
}

let prices: ReturnType<typeof table>;
let requests: ReturnType<typeof table>;

beforeEach(() => {
  vi.clearAllMocks();
  prices = table({ inr_price_minor: 39900, usd_price_minor: 499 });
  requests = table({ requested_by: "admin-a" });
  from.mockImplementation((name: string) => (name === "subscription_plan_prices" ? prices : requests));
  rpc.mockResolvedValue({ error: null });
});

describe("subscription price reductions need a second admin", () => {
  it("holds a lower price as a request instead of applying it", async () => {
    expect(await save({ data: { planId: "student", inrPrice: 1, usdPrice: 4.99 }, context: admin("admin-a") })).toMatchObject({ pending: true });
    expect(prices.upsert).not.toHaveBeenCalled();
    expect(requests.insert).toHaveBeenCalledWith({ plan_id: "student", inr_price_minor: 100, usd_price_minor: 499, requested_by: "admin-a" });
  });

  it("applies a price that is not lower straight away", async () => {
    expect(await save({ data: { planId: "student", inrPrice: 499, usdPrice: 4.99 }, context: admin("admin-a") })).toMatchObject({ pending: false });
    expect(prices.upsert).toHaveBeenCalledWith(expect.objectContaining({ plan_id: "student", inr_price_minor: 49900, usd_price_minor: 499 }), { onConflict: "plan_id" });
    expect(requests.insert).not.toHaveBeenCalled();
  });

  it("refuses approval by the admin who requested the reduction", async () => {
    await expect(decide({ data: { id: "request", approve: true }, context: admin("admin-a") })).rejects.toThrow("Another admin must approve");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("lets a different admin approve it", async () => {
    expect(await decide({ data: { id: "request", approve: true }, context: admin("admin-b") })).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith("approve_subscription_price_request", { _id: "request", _approver: "admin-b" });
  });

  it("denies non-admins", async () => {
    const context = { userId: "user", supabase: { rpc: vi.fn().mockResolvedValue({ data: false }) } };
    await expect(save({ data: { planId: "student", inrPrice: 1, usdPrice: 1 }, context })).rejects.toThrow("Forbidden");
    expect(from).not.toHaveBeenCalled();
  });
});
