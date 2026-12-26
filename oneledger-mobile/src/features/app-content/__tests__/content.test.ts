import { readFileSync } from "node:fs";
import { join } from "node:path";

import { setLocale } from "@/i18n/store";

import { BUNDLED } from "../bundled";
import { getAppContent, readContent, resetAppContentForTests, safeCode, wordsIn, type AppContent } from "../content";
import { refreshAppContent } from "../refresh";

const mockRpc = jest.fn();
const mockKv = new Map<string, string>();
jest.mock("@/api/supabase", () => ({ supabase: { rpc: (...args: unknown[]) => mockRpc(...args) } }));
jest.mock("@/lib/sync-kv", () => ({ readSync: (k: string) => mockKv.get(k) ?? null, writeSync: (k: string, v: string) => void mockKv.set(k, v) }));

const published = (over: Partial<AppContent> = {}, settings: object = {}): AppContent => ({ ...BUNDLED, stamp: "s1", ...over, settings: { ...BUNDLED.settings, ...settings } });
const permit = BUNDLED.services[0];

beforeEach(() => { resetAppContentForTests(); mockKv.clear(); mockRpc.mockReset(); });
afterAll(() => setLocale("en"));

test("a published fee, code and amount replace the ones in the app, and stay after a restart", async () => {
  mockRpc.mockResolvedValue({ data: published({ services: [{ ...permit, fee: 7000 }] }, { amounts: [700], irembo_bill_mtn: "*182*9*{bill}#" }), error: null });
  await refreshAppContent();
  expect(mockRpc).toHaveBeenCalledWith("app_content", { p_stamp: null });
  resetAppContentForTests(); // the app was closed
  expect(getAppContent().services).toEqual([{ ...permit, fee: 7000 }]); // the others were taken off
  expect(getAppContent().settings).toMatchObject({ amounts: [700], irembo_bill_mtn: "*182*9*{bill}#" });
});

test("no connection, a refusal, or nothing new keeps the last copy", async () => {
  mockRpc.mockResolvedValue({ data: published({}, { amounts: [700] }), error: null });
  await refreshAppContent();
  for (const answer of [{ data: null, error: { message: "refused" } }, { data: { stamp: "s1", unchanged: true }, error: null }, { data: "nonsense", error: null }]) {
    mockRpc.mockResolvedValue(answer);
    await refreshAppContent();
    expect(getAppContent().settings.amounts).toEqual([700]);
  }
  mockRpc.mockRejectedValue(new TypeError("Network request failed"));
  await refreshAppContent();
  expect(getAppContent().settings.amounts).toEqual([700]);
  expect(mockRpc).toHaveBeenLastCalledWith("app_content", { p_stamp: "s1" });
});

test("an entry that could dial or open something else is left out", () => {
  const bad = [{ menu: "*21*0781234567#" }, { menu: "*182*0781234567#" }, { menu: "*182*{pin}#" }, { url: "http://irembo.gov.rw" }, { url: "https://irembo.gov.rw@evil.example/" }, { name: { en: "" } }, { fee: -1 }];
  const read = readContent(published({ services: [permit, ...bad.map((x) => ({ ...permit, ...x }))] }, { irembo_bill_mtn: "*21*{bill}#", ekash_code: "*182*1*2*{receiver}#", balance_airtel: "tel:1", amounts: [0, 1500, "x"] }))!;
  expect(read.services).toEqual([permit]);
  expect(read.settings).toMatchObject({ irembo_bill_mtn: "*182*3*7*{bill}#", ekash_code: BUNDLED.settings.ekash_code, balance_airtel: "", amounts: [1500] });
});

test("words follow the language, with English when there is no translation", () => {
  setLocale("fr");
  expect(wordsIn(permit.name)).toBe("Amendes de circulation");
  expect(wordsIn({ en: "Only English" })).toBe("Only English");
});

test("the app's own copy is whole, and the same as the first list on the server", () => {
  expect(readContent({ ...BUNDLED, stamp: "x" })).toEqual({ ...BUNDLED, stamp: "x" });
  expect(BUNDLED.services).toHaveLength(35);
  const sql = readFileSync(join(process.cwd(), "../supabase/migrations/20270419000000_console_app_content.sql"), "utf8").replace(/''/g, "'");
  for (const s of BUNDLED.services) for (const text of [s.id, s.name.en, s.name.fr!, s.hint.en, s.hint.fr!, s.url]) expect(sql).toContain(text);
  expect(safeCode("*909#")).toBe(true);
});
