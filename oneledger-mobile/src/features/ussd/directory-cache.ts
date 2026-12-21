import type { SqlDb } from "@/offline/sql";
import { DIRECTORY_CATEGORIES, type ServiceCodeListItem } from "./types";

export const DIRECTORY_CACHE_TTL_MS = 15 * 60_000;
const KEY = "directory-v1";

// Cached entries are for browsing only. Opening a code always revalidates online.
// Short expiry bounds unseen revocations; an online empty result replaces the cache.
export async function writeDirectoryCache(db: SqlDb, codes: ServiceCodeListItem[], now = Date.now()): Promise<void> {
  const verified = codes.filter(c => c.verified && c.state === "published");
  await db.run("INSERT OR REPLACE INTO service_directory_cache (cache_key, fetched_at, payload) VALUES (?, ?, ?)", [KEY, now, JSON.stringify(verified)]);
}

export async function readDirectoryCache(db: SqlDb, now = Date.now()): Promise<{ codes: ServiceCodeListItem[]; fetchedAt: number } | null> {
  const row = await db.get<{ fetched_at: number; payload: string }>("SELECT fetched_at, payload FROM service_directory_cache WHERE cache_key = ?", [KEY]);
  if (!row) return null;
  const age = now - row.fetched_at;
  if (!Number.isFinite(age) || age < 0 || age >= DIRECTORY_CACHE_TTL_MS) {
    await db.run("DELETE FROM service_directory_cache WHERE cache_key = ?", [KEY]);
    return null;
  }
  let parsed: unknown;
  try { parsed = JSON.parse(row.payload); } catch { return null; }
  if (!Array.isArray(parsed) || parsed.length > 200) return null;
  const codes = parsed.filter((c): c is ServiceCodeListItem => c && typeof c === "object" &&
    [c.id, c.slug, c.name, c.template, c.provider].every(v => typeof v === "string") &&
    (c.providerSlug === undefined || typeof c.providerSlug === "string") &&
    (c.providerKind === undefined || typeof c.providerKind === "string") &&
    (c.intent == null || typeof c.intent === "string") &&
    (c.cautionText == null || typeof c.cautionText === "string") &&
    (c.description == null || typeof c.description === "string") &&
    DIRECTORY_CATEGORIES.includes(c.category) && c.verified === true && c.state === "published" &&
    (c.effectiveTo == null || (typeof c.effectiveTo === "string" && Date.parse(c.effectiveTo) > now)));
  return { codes, fetchedAt: row.fetched_at };
}
