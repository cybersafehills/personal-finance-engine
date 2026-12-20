// A tiny key-value store the app can read synchronously while it starts, so the
// first frame already has the person's look (light/dark, Classic/Minimal) instead
// of a default that flips a moment later. Backed by expo-sqlite's kv-store. Only
// non-sensitive display settings go here; anything private stays in the secure
// device store. If the store is unavailable, reads return null and writes are skipped.

type Kv = { getItemSync(key: string): string | null; setItemSync(key: string, value: string): void };

let kv: Kv | null | undefined;
function store(): Kv | null {
  if (kv !== undefined) return kv;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    kv = (require("expo-sqlite/kv-store") as { default: Kv }).default;
  } catch {
    kv = null;
  }
  return kv;
}

export function readSync(key: string): string | null {
  try {
    return store()?.getItemSync(key) ?? null;
  } catch {
    return null;
  }
}

export function writeSync(key: string, value: string): void {
  try {
    store()?.setItemSync(key, value);
  } catch {
    // Not critical: the next launch waits for the real value instead.
  }
}
