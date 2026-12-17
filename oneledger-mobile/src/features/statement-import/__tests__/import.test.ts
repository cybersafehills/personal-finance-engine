import { importRows, loadImportAccounts, MAX_ROWS, pickStatement } from "@/features/statement-import/import";

const mockPick = jest.fn();
jest.mock("expo-file-system", () => ({ File: { pickFileAsync: (...a: unknown[]) => mockPick(...a) } }));
const mockRpc = jest.fn();
jest.mock("@/api/supabase", () => ({ get supabase() { return { rpc: (...a: unknown[]) => mockRpc(...a) }; } }));

const mockSources = jest.fn();
jest.mock("@/features/sharing/sharing", () => ({ loadSharedSources: () => mockSources() }));

const file = (name: string, text: string, size = text.length) => ({ canceled: false, result: { name, size, text: async () => text } });
const row = { occurred_at: "2026-08-01T00:00:00.000Z", amount_minor: 1000, direction: "out" as const, counterparty: null, external_ref: null };

beforeEach(() => jest.clearAllMocks());

describe("statement import", () => {
  it("reads a CSV file on the phone", async () => {
    mockPick.mockResolvedValue(file("a.csv", "Date,Amount\n01/08/2026,-1000\n"));
    expect(await pickStatement()).toEqual({ kind: "picked", name: "a.csv", parsed: { headers: ["Date", "Amount"], rows: [["01/08/2026", "-1000"]] } });
  });

  it("turns away files it cannot use", async () => {
    for (const picked of [file("a.pdf", "x"), file("a.csv", "x", 3 * 1024 * 1024), file("a.csv", "OnlyAHeader\n")]) {
      mockPick.mockResolvedValue(picked);
      expect((await pickStatement()).kind).toBe("problem");
    }
    mockPick.mockResolvedValue({ canceled: true, result: null });
    expect(await pickStatement()).toEqual({ kind: "cancelled" });
  });

  it("gets the account made during setup ready before listing accounts", async () => {
    const order: string[] = [];
    mockRpc.mockImplementation(async (fn: string) => { order.push(fn); return { error: null }; });
    mockSources.mockImplementation(async () => { order.push("list"); return [{ id: "a", currency: "RWF" }]; });
    expect(await loadImportAccounts()).toEqual([{ id: "a", currency: "RWF" }]);
    expect(order).toEqual(["prepare_personal_import_accounts", "list"]);
  });

  it("never reports no account when getting them ready failed", async () => {
    mockRpc.mockResolvedValue({ error: { message: "mfa_required" } });
    mockSources.mockResolvedValue([{ id: "u", currency: "USD" }]);
    await expect(loadImportAccounts()).rejects.toThrow();
    mockSources.mockResolvedValue([{ id: "a", currency: "RWF" }]);
    expect(await loadImportAccounts()).toHaveLength(1);
  });

  it("sends the rows to the chosen account", async () => {
    mockRpc.mockResolvedValue({ data: { created: 1, flagged_possible_duplicate: 1, skipped: 0 }, error: null });
    expect(await importRows("src", [row])).toEqual({ ok: true, created: 1, flagged: 1, skipped: 0 });
    expect(mockRpc).toHaveBeenCalledWith("import_statement_transactions", { p_financial_source_id: "src", p_rows: [row] });
  });

  it("sends nothing without an account, without rows, or past the limit", async () => {
    for (const [id, rows] of [["", [row]], ["src", []], ["src", Array(MAX_ROWS + 1).fill(row)]] as const) {
      expect((await importRows(id, [...rows])).ok).toBe(false);
    }
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("does not claim failure when the outcome is unknown", async () => {
    mockRpc.mockRejectedValue(new Error("offline"));
    expect(await importRows("src", [row])).toMatchObject({ ok: false, message: expect.stringMatching(/couldn't confirm/i) });
    mockRpc.mockResolvedValue({ data: null, error: { message: "You can only import statements for your own accounts." } });
    expect(await importRows("src", [row])).toMatchObject({ message: "You can only import statements for your own accounts." });
  });
});
