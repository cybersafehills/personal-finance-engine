import { openTestDb } from "@/offline/test-db";
import { DIRECTORY_CACHE_TTL_MS, readDirectoryCache, writeDirectoryCache } from "../directory-cache";
import { filterDirectory, rankUsedServices } from "../directory";
import type { ServiceCodeDetail } from "../types";

const code = (id: string, over: Partial<ServiceCodeDetail> = {}): ServiceCodeDetail => ({
  id, slug: id, category: "banking", name: id, template: "*123#", acceptsParameters: false,
  state: "published", verified: true, provider: "Bank", providerSlug: "bank",
  networks: [], description: null, sourceLabel: null, sourceUrl: null, riskText: null, cautionText: null, replacementSlug: null, parameters: [], steps: [], ...over,
});
const now = Date.parse("2026-12-04T08:00:00Z");

it("filters provider, category and code search together without interpreting query syntax", () => {
  const codes = [code("bank"), code("mobile", { category: "mobile_money", providerSlug: "mobile", description: "Receive MONEY" })];
  expect(filterDirectory(codes, { category: "mobile_money", providerSlug: "mobile", query: "money" }).map(c => c.id)).toEqual(["mobile"]);
  expect(filterDirectory(codes, { query: "*123#", providerSlug: "bank" }).map(c => c.id)).toEqual(["bank"]);
  expect(filterDirectory(codes, { query: "%,()" })).toEqual([]);
});
it("ranks actual service actions by frequency and recency, excluding views and bad timestamps", () => {
  const row = (id: string, at: string, action = "opened_dialer") => ({ code: code(id), occurredAt: at, action });
  const used = rankUsedServices([
    row("a", "2026-12-01"), row("a", "2026-12-02"), row("b", "2026-12-03"),
    row("b", "2026-12-04"), row("view-only", "2026-12-05", "viewed"), row("invalid", "bad"),
  ]);
  expect(used.recent.map(c => c.id)).toEqual(["b", "a"]);
  expect(used.frequent.map(c => c.id)).toEqual(["b", "a"]);
});
it("caches every published entry, checked or not, expiring each effective window", async () => {
  const { db, close } = await openTestDb();
  try {
    await writeDirectoryCache(db, [code("valid"), code("unverified", { verified: false }), code("disabled", { state: "temporarily_unavailable" }), code("expired", { effectiveTo: new Date(now).toISOString() })], "s", now);
    expect((await readDirectoryCache(db, now))?.codes.map(c => c.id)).toEqual(["valid", "unverified"]);
  } finally { close(); }
});
it("lasts seven days and and rejects clock rollback", async () => {
  const { db, close } = await openTestDb();
  try {
    expect(DIRECTORY_CACHE_TTL_MS).toBe(7 * 86_400_000);
    await writeDirectoryCache(db, [code("valid")], "s", now);
    expect((await readDirectoryCache(db, now + DIRECTORY_CACHE_TTL_MS - 1))?.codes).toHaveLength(1);
    expect(await readDirectoryCache(db, now + DIRECTORY_CACHE_TTL_MS)).toBeNull();
    await writeDirectoryCache(db, [code("valid")], "s", now);
    expect(await readDirectoryCache(db, now - 1)).toBeNull();
  } finally { close(); }
});
it("replaces cached entries when the server revokes all services, and isolates user databases", async () => {
  const first = await openTestDb(); const second = await openTestDb();
  try {
    await writeDirectoryCache(first.db, [code("valid")], "s", now);
    expect(await readDirectoryCache(second.db, now)).toBeNull();
    await writeDirectoryCache(first.db, [], "s", now);
    expect((await readDirectoryCache(first.db, now))?.codes).toEqual([]);
    await first.db.run("UPDATE service_directory_cache SET payload = ?", ["{bad json"]);
    expect(await readDirectoryCache(first.db, now)).toBeNull();
  } finally { first.close(); second.close(); }
});
