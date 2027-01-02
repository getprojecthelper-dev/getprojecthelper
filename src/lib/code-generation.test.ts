import { beforeEach, describe, expect, it, vi } from "vitest";

const { generateJson, syncProjectWorkspace } = vi.hoisted(() => ({
  generateJson: vi.fn(), syncProjectWorkspace: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({ middleware: () => ({ inputValidator: () => ({ handler: (handler: unknown) => handler }) }) }),
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/project-workspace.server", () => ({ syncProjectWorkspace, placeFixes: async () => [] }));
vi.mock("@/lib/ai.server", () => ({
  generateJson, nullableStr: {}, obj: (value: unknown) => value, str: {}, strArray: {},
}));

import { fixSectionError, generateSection } from "./builder.functions";
import { buildProjectContext } from "./mentor.server";

function client(level: string, kind = "code") {
  return { from: (table: string) => {
    const rows = table === "project_workspace_entries"
      ? [{ path: "src/count.py", content: "total = 5\nprint(total)", type: "file" }]
      : [];
    const query = {
      select: () => query, eq: () => query, lt: () => query, gt: () => query, order: () => query,
      update: () => query,
      maybeSingle: async () => ({ data: table === "projects"
        ? { id: "p1", name: "Count Items", domain: "software", code_complexity: level, tech_stack: ["Python"] }
        : { id: "s1", project_id: "p1", position: 2, title: "Count Items", kind } }),
      then: (resolve: (value: object) => unknown) => resolve({ data: rows, error: null }),
    };
    return query;
  } };
}

const content = {
  language: "python", blocks: [{ title: "Count", code: "print(5)", file: "src/count.py", action: "modify", explanation: ["Print five items."] }],
  files: [{ path: "src/count.py", content: "total = 5\nprint(total)" }], insights: [], business_connection: "Count items.", structure: null,
};

beforeEach(() => {
  generateJson.mockReset();
  syncProjectWorkspace.mockReset();
  generateJson.mockResolvedValue(structuredClone(content));
});

describe("code level reaches generation and review", () => {
  it.each([
    ["easy", "EASY / BEGINNER"], ["intermediate", "INTERMEDIATE"], ["advanced", "PRODUCTION / HARD"],
  ])("passes %s to both AI passes and Mentor", async (level, label) => {
    const supabase = client(level);
    await (generateSection as unknown as (input: object) => Promise<unknown>)({
      data: { sectionId: "s1" }, context: { supabase, userId: "u1" },
    });
    expect(generateJson).toHaveBeenCalledTimes(2);
    for (const call of generateJson.mock.calls) {
      expect(call[0].input).toContain(label);
      expect(call[0].input).toContain("CODE ACCURACY:");
      expect(call[0].input).toContain("total = 5");
      expect(call[0].input).toContain("SAVED FILE CONTENTS");
    }
    const mentorContext = await buildProjectContext(supabase as never, "p1");
    expect(mentorContext).toContain(label);
    expect(mentorContext).toContain("do not say the code ran or tests passed unless execution evidence is supplied");
  });

  it("keeps setup files empty during structure review instead of writing advanced code early", async () => {
    await (generateSection as unknown as (input: object) => Promise<unknown>)({
      data: { sectionId: "s1" }, context: { supabase: client("easy", "structure"), userId: "u1" },
    });
    expect(generateJson.mock.calls[1]?.[0].input).toContain("Keep source modules, tests and notebooks empty");
  });

  it("keeps Easy guidance in reported-error corrections", async () => {
    generateJson.mockResolvedValueOnce({ language: "python", diagnosis: "Missing input", fixed_blocks: [], changes: [] });
    await (fixSectionError as unknown as (input: object) => Promise<unknown>)({
      data: { sectionId: "s1", errorText: "Missing input" }, context: { supabase: client("easy"), userId: "u1" },
    });
    expect(generateJson.mock.calls[0]?.[0].input).toContain("EASY / BEGINNER");
    expect(generateJson.mock.calls[0]?.[0].input).toContain("Preserve real computation, validation, security and edge-case handling");
    expect(generateJson.mock.calls[0]?.[0].input).toContain("CODE ACCURACY:");
  });
});