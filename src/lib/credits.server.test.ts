import { beforeEach, describe, expect, it, vi } from "vitest";

const filters: [string, string][] = [];
let row: { status: string; user_id: string } | null = null;
const rpc = vi.fn(async (name: string) => (name === "has_role" ? { data: false } : { data: "hold-1", error: null }));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    rpc: (name: string) => rpc(name),
    from: () => {
      const query = {
        select: () => query,
        eq: (column: string, value: string) => {
          filters.push([column, value]);
          return query;
        },
        // The fake database only returns a project to its owner, like the real filter.
        maybeSingle: async () => ({
          data: row && filters.some(([c, v]) => c === "user_id" && v === row!.user_id) ? row : null,
        }),
      };
      return query;
    },
  },
}));

import { holdCredits, ProjectReadOnlyError } from "@/lib/credits.server";

describe("completed-project check before AI work", () => {
  beforeEach(() => {
    filters.length = 0;
    rpc.mockClear();
  });

  it("refuses AI work on the caller's own completed project", async () => {
    row = { status: "completed", user_id: "owner" };
    await expect(holdCredits("owner", "document_score", "p1")).rejects.toBeInstanceOf(ProjectReadOnlyError);
    expect(rpc).not.toHaveBeenCalledWith("hold_credits");
  });

  it("does not reveal that another person's project is completed", async () => {
    row = { status: "completed", user_id: "owner" };
    await expect(holdCredits("stranger", "document_score", "p1")).resolves.toBe("hold-1");
    expect(filters).toContainEqual(["user_id", "stranger"]);
  });
});
