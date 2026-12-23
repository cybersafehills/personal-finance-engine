import { answerMove, loadMoves, loadMovesFor, undoMove } from "../moves";

type Row = Record<string, unknown> & { id: string };
const mockTables: Record<string, Row[]> = { transactions: [], transfer_links: [] };
const mockChanged = jest.fn();
let mockWriteError: { code: string; message: string } | null = null;
let mockDeletesNothing = false;

jest.mock("@/offline/runtime", () => ({ notifyDataChanged: () => mockChanged() }));

// A small stand-in for the query builder: it really applies the filters.
jest.mock("@/api/supabase", () => ({
  supabase: {
    from: (table: string) => {
      const tests: ((r: Row) => boolean)[] = [];
      let max = Infinity;
      let deleting = false;
      const value = (r: Row, column: string) => r[column] as string;
      const q: Record<string, unknown> = {
        select: () => q,
        order: () => q,
        eq: (c: string, v: unknown) => (tests.push((r) => r[c] === v), q),
        neq: (c: string, v: unknown) => (tests.push((r) => r[c] !== v), q),
        in: (c: string, v: unknown[]) => (tests.push((r) => v.includes(r[c])), q),
        gt: (c: string, v: string) => (tests.push((r) => value(r, c) > v), q),
        gte: (c: string, v: string) => (tests.push((r) => Date.parse(value(r, c)) >= Date.parse(v)), q),
        lte: (c: string, v: string) => (tests.push((r) => Date.parse(value(r, c)) <= Date.parse(v)), q),
        limit: (n: number) => ((max = n), q),
        delete: () => ((deleting = true), q),
        insert: async (row: Row) => {
          if (!mockWriteError) mockTables[table].push({ ...row, id: `link-${mockTables[table].length + 1}`, created_at: "2026-11-20T00:00:00Z" });
          return { error: mockWriteError };
        },
        then: (done: (a: unknown) => unknown) => {
          const hit = mockTables[table].filter((r) => tests.every((t) => t(r))).sort((a, b) => (a.id < b.id ? -1 : 1)).slice(0, max);
          if (deleting && mockDeletesNothing) return Promise.resolve({ data: [], error: null }).then(done);
          if (deleting) mockTables[table] = mockTables[table].filter((r) => !hit.includes(r));
          return Promise.resolve({ data: hit, error: null }).then(done);
        },
      };
      return q;
    },
  },
}));

const NOW = Date.parse("2026-11-20T12:00:00Z");
const row = (id: string, over: Partial<Row> = {}): Row => ({
  id, workspace_id: "w1", account_id: "momo", direction: "out", currency: "RWF", principal_effect_rwf: -5000,
  occurred_at: "2026-11-18T10:00:00Z", settlement_state: "settled", dedupe_state: "unique", accounts: { name: "MoMo" }, ...over,
});
const arrival = (id: string, over: Partial<Row> = {}) =>
  row(id, { direction: "in", principal_effect_rwf: 5000, account_id: "bank", accounts: { name: "Bank" }, occurred_at: "2026-11-18T10:05:00Z", ...over });

beforeEach(() => {
  mockTables.transactions = [row("a-out"), arrival("b-in")];
  mockTables.transfer_links = [];
  mockWriteError = null;
  mockDeletesNothing = false;
  mockChanged.mockReset();
});

describe("OL-IOS-028: moves between the person's own wallets", () => {
  it("suggests a likely pair and links nothing by itself", async () => {
    const { suggested, marked } = await loadMoves("w1", NOW);
    expect(suggested).toEqual([
      {
        linkId: null, workspaceId: "w1", amountMinor: 5000, currency: "RWF",
        out: { id: "a-out", wallet: "MoMo", occurredAt: "2026-11-18T10:00:00Z" },
        in: { id: "b-in", wallet: "Bank", occurredAt: "2026-11-18T10:05:00Z" },
      },
    ]);
    expect(marked).toEqual([]);
    expect(mockTables.transfer_links).toEqual([]);
  });

  it.each([
    ["the same wallet", { account_id: "momo" }],
    ["another currency", { currency: "USD" }],
    ["a different amount", { principal_effect_rwf: 4000 }],
    ["more than a day apart", { occurred_at: "2026-11-19T11:00:00Z" }],
    ["another Space", { workspace_id: "w2" }],
    ["an unsettled entry", { settlement_state: "pending" }],
    ["a merged duplicate", { dedupe_state: "merged" }],
  ])("does not suggest %s", async (_name, over) => {
    mockTables.transactions = [row("a-out"), arrival("b-in", over)];
    expect((await loadMoves("w1", NOW)).suggested).toEqual([]);
    expect((await loadMovesFor("a-out")).suggested).toEqual([]);
  });

  it("offers the same pair from either entry's page", async () => {
    expect((await loadMovesFor("a-out")).suggested.map((m) => [m.out.id, m.in.id])).toEqual([["a-out", "b-in"]]);
    expect((await loadMovesFor("b-in")).suggested.map((m) => [m.out.id, m.in.id])).toEqual([["a-out", "b-in"]]);
  });

  it("marks a pair, shows it on both entries, and undoes it", async () => {
    const [pair] = (await loadMovesFor("b-in")).suggested;
    await answerMove(pair, "linked");
    expect(mockTables.transfer_links).toEqual([
      expect.objectContaining({ workspace_id: "w1", out_transaction_id: "a-out", in_transaction_id: "b-in", status: "linked" }),
    ]);
    expect(mockChanged).toHaveBeenCalledTimes(1);
    for (const id of ["a-out", "b-in"]) expect((await loadMovesFor(id)).marked?.linkId).toBe("link-1");
    expect(await loadMoves("w1", NOW)).toMatchObject({ suggested: [], marked: [{ linkId: "link-1" }] });

    await undoMove("link-1");
    expect(mockTables.transfer_links).toEqual([]);
    expect(mockChanged).toHaveBeenCalledTimes(2);
    expect((await loadMoves("w1", NOW)).suggested).toHaveLength(1);
  });

  it("remembers a pair that is not a move, and lets that be taken back", async () => {
    const [pair] = (await loadMoves("w1", NOW)).suggested;
    await answerMove(pair, "dismissed");
    expect(await loadMoves("w1", NOW)).toMatchObject({ suggested: [], marked: [], refused: [{ linkId: "link-1" }] });
    expect(await loadMovesFor("a-out")).toEqual({ marked: null, suggested: [] });
    await undoMove("link-1");
    expect((await loadMovesFor("a-out")).suggested).toHaveLength(1);
  });

  it("says why a change was refused, and never claims it was saved", async () => {
    const [pair] = (await loadMoves("w1", NOW)).suggested;
    mockWriteError = { code: "23505", message: "duplicate key" };
    await expect(answerMove(pair, "linked")).rejects.toThrow("One of these entries is already part of a move.");
    mockWriteError = { code: "42501", message: "row-level security" };
    await expect(answerMove(pair, "linked")).rejects.toThrow("You can't change moves in this Space.");
    mockDeletesNothing = true;
    await expect(undoMove("link-1")).rejects.toThrow("You can't change moves in this Space.");
    expect(mockChanged).not.toHaveBeenCalled();
  });
});
