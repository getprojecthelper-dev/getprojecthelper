import { describe, expect, it } from "vitest";
import { placeFixes, saveFileContent } from "./project-workspace.server";

type Row = { path: string; type: string; content: string; revision: number; edited: boolean };
/** Small stand-in that honours the filters, so a stale revision really matches nothing. */
function db(rows: Row[]) {
  return {
    from: (table: string) => {
      const filters: Record<string, unknown> = {};
      let change: Partial<Row> | null = null;
      const match = () =>
        rows.filter((row) =>
          Object.entries(filters).every(
            ([k, v]) => k === "project_id" || row[k as keyof Row] === v,
          ),
        );
      const query = {
        select: () => query,
        update: (value: Partial<Row>) => ((change = value), query),
        eq: (key: string, value: unknown) => ((filters[key] = value), query),
        maybeSingle: async () => {
          const row = match()[0];
          if (row && change) Object.assign(row, change);
          return { data: row ? { ...row } : null, error: null };
        },
        then: (done: (value: object) => unknown) =>
          done({
            data: table === "build_sections" ? [] : rows.map((row) => ({ ...row })),
            error: null,
          }),
      };
      return query;
    },
  } as never;
}
const file = (over: Partial<Row> = {}): Row => ({
  path: "a.py",
  type: "file",
  content: "x = 1\ny = 1",
  revision: 3,
  edited: true,
  ...over,
});

describe("saving files", () => {
  it("saves over the version it was based on and refuses an older copy", async () => {
    const rows = [file()];
    expect(
      await saveFileContent(db(rows), "p", { path: "a.py", content: "new", revision: 3 }),
    ).toMatchObject({ revision: 4 });
    expect(
      await saveFileContent(db(rows), "p", { path: "a.py", content: "old copy", revision: 3 }),
    ).toBeNull();
    expect(rows[0]!.content).toBe("new");
  });

  it("puts a fix into an edited file without touching the student's other lines", async () => {
    const rows = [file({ content: "# mine\nx = 1\ny = 1" })];
    expect(
      await placeFixes(db(rows), "p", [{ file: "a.py", before: "x = 1", after: "x = 2" }]),
    ).toEqual([]);
    expect(rows[0]!.content).toBe("# mine\nx = 2\ny = 1");
  });

  it("reports a fix it cannot place instead of guessing", async () => {
    const rows = [file({ content: "rewritten()" })];
    expect(
      await placeFixes(db(rows), "p", [{ file: "a.py", before: "x = 1", after: "x = 2" }]),
    ).toEqual(["a.py"]);
    expect(rows[0]!.content).toBe("rewritten()");
  });
});
