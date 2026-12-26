import { beforeEach, describe, expect, it, vi } from "vitest";

const { generateJson } = vi.hoisted(() => ({ generateJson: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = { middleware: () => builder, inputValidator: () => builder, handler: (handler: unknown) => handler };
    return builder;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/ai.server", () => ({ generateJson, obj: (value: unknown) => value, str: {} }));

import { generateBudget, generateSchedule } from "./pm.functions";

type Handler = (input: { data: { projectId: string }; context: { userId: string; supabase: unknown } }) => Promise<{ count: number }>;

function database(error: unknown) {
  const query = {
    select: vi.fn(), eq: vi.fn(), order: vi.fn(), maybeSingle: vi.fn(), insert: vi.fn(),
  };
  query.select.mockReturnValue(query);
  query.eq.mockReturnValue(query);
  query.order.mockResolvedValue({ data: [], error: null });
  query.maybeSingle.mockResolvedValue({ data: { name: "Test project" }, error: null });
  query.insert.mockReturnValue({ select: vi.fn().mockResolvedValue({ data: [], error }) });
  return { from: vi.fn(() => query), query };
}

beforeEach(() => {
  vi.clearAllMocks();
  generateJson.mockResolvedValue({
    lines: [{ category: "materials", item_name: "Equipment", planned: 10, actual: 0, notes: "" }],
    tasks: [{ name: "Planning", status: "not_started" }],
  });
});

describe("project plan save failures", () => {
  it.each([
    ["budget", generateBudget],
    ["schedule", generateSchedule],
  ])("keeps database details private when saving a %s", async (_name, fn) => {
    const db = database({ message: "permission denied for table budget_lines; private schema detail", code: "42501" });
    await expect((fn as unknown as Handler)({ data: { projectId: "project" }, context: { userId: "owner", supabase: db } }))
      .rejects.toThrow(/^The generated project plan could not be saved\. Please try again\.$/);
    expect(db.query.insert).toHaveBeenCalled();
  });

  it("still saves a generated budget successfully", async () => {
    const db = database(null);
    expect(await (generateBudget as unknown as Handler)({ data: { projectId: "project" }, context: { userId: "owner", supabase: db } })).toEqual({ count: 1 });
    expect(db.query.insert).toHaveBeenCalledWith([expect.objectContaining({ user_id: "owner", project_id: "project", planned: 10 })]);
  });
});