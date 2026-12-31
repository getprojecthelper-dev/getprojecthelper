import { beforeEach, describe, expect, it, vi } from "vitest";

const { generateJson } = vi.hoisted(() => ({ generateJson: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({
    middleware: () => ({ inputValidator: () => ({ handler: (handler: unknown) => handler }) }),
  }),
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/project-workspace.server", () => ({ syncProjectWorkspace: vi.fn() }));
vi.mock("@/lib/ai.server", () => ({
  generateJson,
  nullableStr: {},
  obj: (value: unknown) => value,
  str: {},
  strArray: {},
}));

import { suggestProjects } from "./builder.functions";

const query = {
  select: () => query,
  eq: () => query,
  order: () => query,
  limit: async () => ({ data: [{ name: "Retail Demand Forecasting Dashboard" }] }),
};
const suggest = (data: object) =>
  (suggestProjects as unknown as (input: object) => Promise<{ title: string }[]>)({
    data: { idea: "", jobDescription: "", skills: "", domain: "data_science", page: 1, ...data },
    context: { userId: "u1", supabase: { from: () => query } },
  });
const prompt = (call: number) => generateJson.mock.calls[call]![0].input as string;

beforeEach(() => {
  generateJson.mockReset();
  generateJson.mockResolvedValue({
    projects: [
      "Retail Sales Forecasting Dashboard",
      "Customer Churn Risk Explorer",
      "Bus Delay Map",
      "Flood Alert Planner",
    ].map((title) => ({ title, market_score: 70, market_signals: [] })),
  });
});

describe("suggesting projects", () => {
  it("puts new ideas before anything like the student's projects and earlier ideas", async () => {
    const found = await suggest({ exclude: ["Customer Churn Risk Explorer"] });
    expect(found.map((idea) => idea.title)).toEqual([
      "Bus Delay Map",
      "Flood Alert Planner",
      "Retail Sales Forecasting Dashboard",
    ]);
    expect(prompt(0)).toContain("Retail Demand Forecasting Dashboard");
    expect(prompt(0)).toContain("Customer Churn Risk Explorer");
  });

  it("asks a different question every time", async () => {
    await suggest({ exclude: [] });
    await suggest({ exclude: [] });
    expect(prompt(0)).not.toBe(prompt(1));
  });

  it("stays on the student's own idea", async () => {
    await suggest({ idea: "Predict customer churn", exclude: [] });
    expect(prompt(0)).toContain("Idea: Predict customer churn");
    expect(prompt(0)).toContain("Stay on the student's topic");
  });
});
