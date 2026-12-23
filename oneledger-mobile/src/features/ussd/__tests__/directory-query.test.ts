import { openTestDb } from "@/offline/test-db";
import { setOfflineRuntime } from "@/offline/runtime";
import { readDirectoryCache } from "../directory-cache";
import { getDirectorySnapshot, getServiceCodeBySlug } from "../queries";

// A tiny stand-in for the server: the published rows, and what the network does.
let mockRows: Record<string, unknown>[] = [];
let mockError: { message: string; code?: string } | null = null;
let mockHold: Promise<void> | null = null;
const mockPages: number[] = [];
jest.mock("@/api/bearer", () => ({ bearerPost: jest.fn() }));
jest.mock("@/features/pay/payment-accounts", () => ({ activeWorkspace: jest.fn() }));
jest.mock("@/api/supabase", () => ({
  supabase: {
    from: (table: string) => {
      const answer = async (data: unknown, count?: number) => {
        if (mockHold) await mockHold;
        return mockError ? { data: null, error: mockError, count: null } : { data, error: null, count };
      };
      const newest = () => [...mockRows].map((r) => ({ updated_at: String(r.updated_at) })).sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 1);
      const chain = {
        select: () => chain,
        order: () => chain,
        eq: (_: string, slug: string) => ({ maybeSingle: () => answer(mockRows.find((r) => r.slug === slug) ?? null) }),
        limit: () => (table === "service_providers" ? answer([{ updated_at: "p" }], 1) : answer(newest(), mockRows.length)),
        range: (from: number, to: number) => { mockPages.push(from); return answer(mockRows.slice(from, to + 1)); },
      };
      return chain;
    },
  },
}));

const row = (slug: string, over: Record<string, unknown> = {}) => ({
  id: slug, slug, category: "utilities", intent: "pay_water", display_name_en: slug, ussd_template: "*1*{account}#", accepts_parameters: true, state: "published",
  verified_at: null, description_en: null, caution_text: null, effective_to: null, supported_networks: ["mtn"], updated_at: "2026-12-01",
  official_source_url: null, official_source_label: null, risk_text: null, replacement_code_id: null, provider: { display_name: "Water", slug: "water", kind: "utility" },
  parameters: [{ key: "account", label_en: "Customer number", kind: "account_reference", required: true, position: 0, format_regex: null, format_hint_en: null, min_length: null, max_length: null }],
  steps: [{ position: 0, instruction_en: "Dial it." }], ...over,
});
const OFFLINE = { message: "TypeError: Network request failed", code: "" };

let db: Awaited<ReturnType<typeof openTestDb>>["db"], close: () => void;
beforeEach(async () => {
  mockRows = [row("a")]; mockError = null; mockHold = null; mockPages.length = 0;
  ({ db, close } = await openTestDb());
  setOfflineRuntime({ db, userId: "owner", bootstrapped: true });
});
afterEach(() => { setOfflineRuntime(null); close(); });
const slugs = async () => (await getDirectorySnapshot()).codes.map((c) => c.slug);

it("brings in new codes and drops withdrawn ones at the next sync", async () => {
  expect(await slugs()).toEqual(["a"]);
  mockRows = [row("a"), row("b", { updated_at: "2026-12-02" })];
  expect(await slugs()).toEqual(["a", "b"]);
  mockRows = [row("b", { updated_at: "2026-12-02" })];
  expect(await slugs()).toEqual(["b"]);
  mockError = OFFLINE;
  expect(await slugs()).toEqual(["b"]);
});
it("downloads the list again only when something changed", async () => {
  await slugs(); await slugs();
  expect(mockPages).toHaveLength(1);
  mockRows = [row("a", { ussd_template: "*2*{account}#", updated_at: "2026-12-03" })];
  expect((await getDirectorySnapshot()).codes[0].template).toBe("*2*{account}#");
  expect(mockPages).toHaveLength(2);
});
it("reads every code however many there are", async () => {
  mockRows = Array.from({ length: 1201 }, (_, i) => row(`c${i}`));
  expect(await slugs()).toHaveLength(1201);
  expect(mockPages).toEqual([0, 500, 1000]);
  expect((await readDirectoryCache(db))?.codes).toHaveLength(1201);
});
it("opens a saved code with its details while offline", async () => {
  await slugs();
  mockError = OFFLINE;
  const snapshot = await getDirectorySnapshot();
  expect(snapshot.cachedAt).not.toBeNull();
  const code = await getServiceCodeBySlug("a");
  expect(code).toMatchObject({ cachedAt: snapshot.cachedAt, networks: ["mtn"], parameters: [{ key: "account" }], steps: ["Dial it."] });
  await expect(getServiceCodeBySlug("never-synced")).rejects.toThrow();
});
it("never falls back to the saved copy after an authorization refusal", async () => {
  await slugs();
  mockError = { message: "permission denied", code: "42501" };
  await expect(getDirectorySnapshot()).rejects.toMatchObject({ code: "42501" });
  await expect(getServiceCodeBySlug("a")).rejects.toThrow("permission denied");
});
it("does not return another account's in-flight result, but survives a sync finishing", async () => {
  let go!: () => void;
  mockHold = new Promise((resolve) => { go = resolve; });
  const synced = getDirectorySnapshot();
  setOfflineRuntime({ db, userId: "owner", bootstrapped: true });
  go();
  await expect(synced).resolves.toMatchObject({ cachedAt: null });
  mockHold = new Promise((resolve) => { go = resolve; });
  const pending = getDirectorySnapshot();
  setOfflineRuntime(null);
  go();
  await expect(pending).rejects.toThrow("account changed");
});
