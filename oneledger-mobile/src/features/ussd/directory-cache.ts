import type { SqlDb } from "@/offline/sql";
import { DIRECTORY_CATEGORIES, type ServiceCodeDetail } from "./types";

/** How long a phone without internet may keep using its copy. A code withdrawn meanwhile goes at the next sync. */
export const DIRECTORY_CACHE_TTL_MS = 7 * 24 * 60 * 60_000;
const KEY = "directory-v2";

export type CachedDirectory = { codes: ServiceCodeDetail[]; fetchedAt: number; stamp: string };

// The whole published directory with the details needed to dial, so new codes
// work offline too. Each write replaces everything: a withdrawn code is not
// visible to the phone any more, so only a full copy can drop it.
export async function writeDirectoryCache(db: SqlDb, codes: ServiceCodeDetail[], stamp = "", now = Date.now()): Promise<void> {
  const published = codes.filter((c) => c.state === "published");
  await db.run("INSERT OR REPLACE INTO service_directory_cache (cache_key, fetched_at, payload) VALUES (?, ?, ?)", [KEY, now, JSON.stringify({ stamp, codes: published })]);
  await db.run("DELETE FROM service_directory_cache WHERE cache_key <> ?", [KEY]);
}

/** The server said nothing changed: the copy is as good as new. */
export async function touchDirectoryCache(db: SqlDb, now = Date.now()): Promise<void> {
  await db.run("UPDATE service_directory_cache SET fetched_at = ? WHERE cache_key = ?", [now, KEY]);
}

const text = (v: unknown) => typeof v === "string";
const optional = (v: unknown) => v == null || typeof v === "string";

export async function readDirectoryCache(db: SqlDb, now = Date.now()): Promise<CachedDirectory | null> {
  const row = await db.get<{ fetched_at: number; payload: string }>("SELECT fetched_at, payload FROM service_directory_cache WHERE cache_key = ?", [KEY]);
  if (!row) return null;
  const age = now - row.fetched_at;
  if (!Number.isFinite(age) || age < 0 || age >= DIRECTORY_CACHE_TTL_MS) {
    await db.run("DELETE FROM service_directory_cache WHERE cache_key = ?", [KEY]);
    return null;
  }
  let parsed: { stamp?: unknown; codes?: unknown } | null;
  try { parsed = JSON.parse(row.payload); } catch { return null; }
  if (!parsed || !Array.isArray(parsed.codes)) return null;
  const codes = parsed.codes.filter((c): c is ServiceCodeDetail => c && typeof c === "object" &&
    [c.id, c.slug, c.name, c.template, c.provider].every(text) &&
    [c.providerSlug, c.providerKind, c.intent, c.cautionText, c.description, c.riskText, c.sourceLabel, c.sourceUrl].every(optional) &&
    Array.isArray(c.parameters) && Array.isArray(c.steps) && Array.isArray(c.networks) &&
    DIRECTORY_CATEGORIES.includes(c.category) && c.state === "published" &&
    (c.effectiveTo == null || (typeof c.effectiveTo === "string" && Date.parse(c.effectiveTo) > now)));
  return { codes, fetchedAt: row.fetched_at, stamp: typeof parsed.stamp === "string" ? parsed.stamp : "" };
}
