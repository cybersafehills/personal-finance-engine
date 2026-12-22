// The last good answer of each opted-in query, so a screen opened again draws it on the
// first frame and refreshes quietly (stale-while-revalidate). Memory only: it dies with the
// app. Every key is scoped `user|space|name`, so one account's or Space's answers can never
// be shown under another; the maps below are also emptied when the user changes (sign-out
// included) and trimmed to the active Space when it changes.

const MAX_ENTRIES = 200;
const entries = new Map<string, unknown>();
let scopeOwner: string | null | undefined;

export function queryCacheKey(userId: string | null, spaceId: string | null, name: string): string {
  return `${userId ?? "-"}|${spaceId ?? "-"}|${name}`;
}

export function readQueryCache(key: string): { value: unknown } | null {
  return entries.has(key) ? { value: entries.get(key) } : null;
}

export function writeQueryCache(key: string, value: unknown): void {
  entries.delete(key);
  entries.set(key, value);
  if (entries.size > MAX_ENTRIES) entries.delete(entries.keys().next().value as string);
}

/** Called whenever the signed-in user or active Space changes. */
export function scopeQueryCache(userId: string | null, spaceId: string | null): void {
  const owner = userId ?? "-";
  if (scopeOwner !== undefined && scopeOwner !== owner) entries.clear();
  scopeOwner = owner;
  const prefix = `${owner}|${spaceId ?? "-"}|`;
  for (const key of [...entries.keys()]) if (!key.startsWith(prefix)) entries.delete(key);
}

/** Drops one remembered answer, in every scope, when something on this phone has just made it wrong. */
export function forgetQuery(name: string): void {
  for (const key of [...entries.keys()]) if (key.endsWith(`|${name}`)) entries.delete(key);
}

/** Drops everything: sign-out, and the jest setup between tests. */
export function clearQueryCache(): void {
  entries.clear();
  scopeOwner = undefined;
}
