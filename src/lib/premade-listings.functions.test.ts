import { describe, expect, it, vi } from "vitest";

const { assertAdmin, paymentEnvironment } = vi.hoisted(() => ({ assertAdmin: vi.fn(), paymentEnvironment: vi.fn(() => "live") }));
vi.mock("@/lib/razorpay.server", () => ({ paymentEnvironment }));
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => { const builder = { middleware: () => builder, inputValidator: () => builder, handler: (handler: unknown) => handler }; return builder; } }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/admin-codes", () => ({ assertAdmin }));

import { getLiveListing, listAdminListings, listLiveListings } from "./premade-listings.functions";

const row = {
  id: "4f7f0a1c-8719-4c1f-b75c-0dd62195f90f",
  title: "Data project",
  description: "A complete student data project",
  tech_stack: "Python",
  image_url: null,
  domain: "data_science",
  price_minor: 49900,
  provider_price_id: null,
  is_live: true,
  is_available: true,
  show_on_homepage: false,
};

type Context = { userId: string; supabase: unknown };
const listLive = listLiveListings as unknown as (i: { context: Context }) => Promise<unknown[]>;
const listAdmin = listAdminListings as unknown as (i: { context: Context }) => Promise<unknown[]>;
const getLive = getLiveListing as unknown as (i: { data: { id: string }; context: Context }) => Promise<unknown>;

function listQuery() {
  const query = { select: vi.fn(), eq: vi.fn(), order: vi.fn() };
  query.select.mockReturnValue(query);
  query.eq.mockReturnValue(query);
  query.order.mockResolvedValue({ data: [row], error: null });
  return query;
}

describe("catalog reads without payment configuration", () => {
  it("lists live student catalog records in the connected payment mode", async () => {
    const query = listQuery();
    const supabase = { from: vi.fn(() => query) };
    expect(await listLive({ context: { userId: "student", supabase } })).toHaveLength(1);
    expect(query.eq).toHaveBeenCalledWith("environment", "live");
    expect(query.eq).toHaveBeenCalledWith("is_live", true);
  });

  it("opens a live listing without loading Razorpay configuration", async () => {
    const query = { select: vi.fn(), eq: vi.fn(), maybeSingle: vi.fn() };
    query.select.mockReturnValue(query);
    query.eq.mockReturnValue(query);
    query.maybeSingle.mockResolvedValue({ data: row, error: null });
    const supabase = { from: vi.fn(() => query) };
    expect(await getLive({ data: { id: "4f7f0a1c-8719-4c1f-b75c-0dd62195f90f" }, context: { userId: "student", supabase } })).toMatchObject({ id: "4f7f0a1c-8719-4c1f-b75c-0dd62195f90f", isLive: true });
    // A link to a listing from the other payment mode must not open.
    expect(query.eq).toHaveBeenCalledWith("environment", "live");
    expect(query.eq).toHaveBeenCalledWith("id", "4f7f0a1c-8719-4c1f-b75c-0dd62195f90f");
    expect(query.eq).toHaveBeenCalledWith("is_live", true);
  });

  it("keeps admin catalog reads admin-only without requiring Razorpay keys", async () => {
    paymentEnvironment.mockReturnValueOnce("sandbox");
    const query = listQuery();
    const supabase = { from: vi.fn(() => query) };
    expect(await listAdmin({ context: { userId: "admin", supabase } })).toHaveLength(1);
    expect(assertAdmin).toHaveBeenCalled();
    expect(query.eq).toHaveBeenCalledWith("environment", "sandbox");
  });
});
