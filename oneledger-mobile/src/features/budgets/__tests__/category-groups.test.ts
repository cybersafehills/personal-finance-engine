import { canLinkCategories, loadCategoryGroups, saveCategoryGroup } from "../category-groups";

const mockRpc = jest.fn();
const mockSession = jest.fn();
jest.mock("@/api/supabase", () => ({ supabase: { rpc: (...a: unknown[]) => mockRpc(...a) } }));
jest.mock("../budget-session", () => ({ budgetSession: (scope: unknown) => mockSession(scope) }));

type Row = Record<string, unknown>;
type Call = { table: string; op: "select" | "insert" | "update"; values?: Row };

/** A small stand-in for the database: real rows, the filters the app sends, and the owner-only rule. */
function database(tables: Record<string, Row[]>, options: { owner?: boolean; fail?: (call: Call) => { code?: string } | null } = {}) {
  const calls: Call[] = [];
  const from = (table: string) => {
    const call: Call = { table, op: "select" };
    const filters: ((row: Row) => boolean)[] = [];
    let range: [number, number] | null = null;
    const run = () => {
      calls.push(call);
      const error = options.fail?.(call);
      if (error) return { data: null, error };
      const rows = tables[table] ??= [];
      if (call.op === "insert") {
        if (options.owner === false) return { data: null, error: { code: "42501" } };
        rows.push({ id: `new-${rows.length}`, effective_until: null, ...call.values });
        return { data: null, error: null };
      }
      let found = rows.filter((row) => filters.every((f) => f(row)));
      if (call.op === "update") {
        // Row Level Security hides the row from the update: nothing changes and no error comes back.
        if (options.owner === false) found = [];
        for (const row of found) Object.assign(row, call.values);
      }
      return { data: range ? found.slice(range[0], range[1] + 1) : found, error: null };
    };
    const query: Record<string, unknown> = {
      select: () => query, order: () => query,
      insert: (values: Row) => { call.op = "insert"; call.values = values; return query; },
      update: (values: Row) => { call.op = "update"; call.values = values; return query; },
      eq: (key: string, value: unknown) => { filters.push((r) => r[key] === value); return query; },
      neq: (key: string, value: unknown) => { filters.push((r) => r[key] !== value); return query; },
      is: (key: string, value: unknown) => { filters.push((r) => r[key] === value); return query; },
      not: (key: string, _op: string, value: unknown) => { filters.push((r) => r[key] !== value); return query; },
      range: (a: number, b: number) => { range = [a, b]; return query; },
      then: (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => Promise.resolve().then(run).then(resolve, reject),
    };
    return query;
  };
  mockSession.mockResolvedValue({ from });
  return { calls, links: () => tables.budget_category_mappings ?? [] };
}

const scope = { workspaceId: "space-a", userId: "user-a" };
const now = new Date("2026-12-28T12:00:00Z");
const link = (over: Row = {}): Row => ({
  id: "m1", workspace_id: "space-a", category: "Food", allocation_type: "WANTS",
  effective_from: "1970-01-01", effective_until: null, created_at: "2026-12-01T08:00:00Z", ...over,
});
const paid = (category: string | null, over: Row = {}): Row => ({
  workspace_id: "space-a", category, direction: "out", settlement_state: "settled", dedupe_state: "unique", ...over,
});

beforeEach(() => { mockRpc.mockReset(); mockSession.mockReset(); });

describe("saveCategoryGroup", () => {
  it("makes the first group cover everything already recorded in the category", async () => {
    const db = database({ budget_category_mappings: [] });
    expect(await saveCategoryGroup(scope, "Food", "ESSENTIALS", now)).toBe("saved");
    expect(db.links()).toEqual([expect.objectContaining({
      workspace_id: "space-a", category: "Food", allocation_type: "ESSENTIALS", effective_from: "1970-01-01", effective_until: null,
    })]);
  });

  it("starts a later change today and keeps the earlier group for earlier days", async () => {
    const db = database({ budget_category_mappings: [link()] });
    expect(await saveCategoryGroup(scope, "Food", "ESSENTIALS", now)).toBe("saved");
    expect(db.links()).toEqual([
      expect.objectContaining({ allocation_type: "WANTS", effective_until: "2026-12-27" }),
      expect.objectContaining({ allocation_type: "ESSENTIALS", effective_from: "2026-12-28", effective_until: null }),
    ]);
  });

  it("corrects a group chosen today in place, so a wrong tap does not stick", async () => {
    // 22:30 UTC on the 27th is already the 28th in Kigali.
    const db = database({ budget_category_mappings: [link({ created_at: "2026-12-27T22:30:00Z" })] });
    expect(await saveCategoryGroup(scope, "Food", "ESSENTIALS", now)).toBe("saved");
    expect(db.links()).toEqual([expect.objectContaining({ allocation_type: "ESSENTIALS", effective_from: "1970-01-01", effective_until: null })]);
  });

  it("starts today when the category had a group before and has none now", async () => {
    const db = database({ budget_category_mappings: [link({ effective_until: "2026-12-10" })] });
    expect(await saveCategoryGroup(scope, "Food", "ESSENTIALS", now)).toBe("saved");
    expect(db.links()[1]).toMatchObject({ allocation_type: "ESSENTIALS", effective_from: "2026-12-28" });
  });

  it("writes nothing when the group is already the chosen one", async () => {
    const db = database({ budget_category_mappings: [link()] });
    expect(await saveCategoryGroup(scope, "Food", "WANTS", now)).toBe("saved");
    expect(db.calls.map((c) => c.op)).toEqual(["select"]);
  });

  it("leaves another Space's link alone", async () => {
    const db = database({ budget_category_mappings: [link({ workspace_id: "space-b" })] });
    expect(await saveCategoryGroup(scope, "Food", "ESSENTIALS", now)).toBe("saved");
    expect(db.links()[0]).toEqual(link({ workspace_id: "space-b" }));
    expect(db.links()[1]).toMatchObject({ workspace_id: "space-a", effective_from: "1970-01-01" });
  });

  it.each([
    ["a new link", []],
    ["a change", [link()]],
    ["a correction made the same day", [link({ created_at: "2026-12-28T08:00:00Z" })]],
  ])("reports a refusal for %s, and changes nothing", async (_name, rows) => {
    const db = database({ budget_category_mappings: rows.map((r) => ({ ...r })) }, { owner: false });
    expect(await saveCategoryGroup(scope, "Food", "ESSENTIALS", now)).toBe("denied");
    expect(db.links()).toEqual(rows);
  });

  it("puts the old group back when the new one cannot be saved", async () => {
    const db = database({ budget_category_mappings: [link()] }, { fail: (c) => (c.op === "insert" ? { code: "XX000" } : null) });
    expect(await saveCategoryGroup(scope, "Food", "ESSENTIALS", now)).toBe("unavailable");
    expect(db.links()).toEqual([link()]);
  });

  it("does not claim a save when the connection drops or the Space changed", async () => {
    mockSession.mockRejectedValueOnce(new Error("offline"));
    expect(await saveCategoryGroup(scope, "Food", "WANTS", now)).toBe("unavailable");
    mockSession.mockResolvedValueOnce(null);
    expect(await saveCategoryGroup(scope, "Food", "WANTS", now)).toBe("denied");
  });
});

describe("loadCategoryGroups", () => {
  it("lists used, listed and linked categories of this Space, those without a group first", async () => {
    database({
      transactions: [
        paid("Food"), paid("Food"), paid("Rent"), paid("Airtime"), paid(null), paid(" "),
        paid("Salary", { direction: "in" }), paid("Copy", { dedupe_state: "merged" }),
        paid("Pending", { settlement_state: "pending" }), paid("Other Space", { workspace_id: "space-b" }),
      ],
      workspace_categories: [
        { workspace_id: "space-a", label: "School", is_archived: false },
        { workspace_id: "space-a", label: "Old", is_archived: true },
      ],
      budget_category_mappings: [link({ category: "Rent", allocation_type: "ESSENTIALS" }), link({ id: "m2", category: "Food", effective_until: "2026-12-01" })],
    });
    expect(await loadCategoryGroups(scope)).toEqual([
      { category: "Food", group: null, payments: 2 },
      { category: "Airtime", group: null, payments: 1 },
      { category: "School", group: null, payments: 0 },
      { category: "Rent", group: "ESSENTIALS", payments: 1 },
    ]);
  });

  it("reads past the first page", async () => {
    database({ transactions: Array.from({ length: 1203 }, () => paid("Food")) });
    expect(await loadCategoryGroups(scope)).toEqual([{ category: "Food", group: null, payments: 1203 }]);
  });

  it("fails rather than showing part of the list", async () => {
    database({}, { fail: (c) => (c.table === "budget_category_mappings" ? {} : null) });
    await expect(loadCategoryGroups(scope)).rejects.toBeTruthy();
  });
});

it("asks the server whether this person owns the Space", async () => {
  mockRpc.mockResolvedValueOnce({ data: true, error: null });
  expect(await canLinkCategories("space-a")).toBe(true);
  expect(mockRpc).toHaveBeenCalledWith("is_workspace_member", { ws_id: "space-a", min_role: "owner" });
  mockRpc.mockResolvedValueOnce({ data: null, error: { code: "x" } });
  expect(await canLinkCategories("space-a")).toBe(false);
});
