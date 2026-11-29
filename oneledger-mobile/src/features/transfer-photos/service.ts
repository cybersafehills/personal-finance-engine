import { bearerPost } from "@/api/bearer";

import { heldVersions, readPhoto, rememberPhoto } from "./cache";

/**
 * A transaction that was paid through one of your payment requests. `name` and
 * `photoUri` are set only while the sender's photo is shared with you; without
 * them the row shows the usual initials.
 */
export type SenderSlot = { name: string | null; photoUri: string | null };

export const BATCH_SIZE = 100;
const VERSION = /^[0-9a-f]{32}$/;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/** Caches any new photo and returns the slots; null when the reply can't be trusted. */
export function readReply(userId: string, body: unknown): Map<string, SenderSlot> | null {
  if (!isRecord(body) || body.ok !== true || !Array.isArray(body.items) || !isRecord(body.photos)) return null;
  for (const [version, data] of Object.entries(body.photos)) {
    // Only ever inline JPEG data: a URL from the server is never loaded.
    if (VERSION.test(version) && typeof data === "string" && BASE64.test(data)) {
      rememberPhoto(userId, version, `data:image/jpeg;base64,${data}`);
    }
  }
  const slots = new Map<string, SenderSlot>();
  for (const item of body.items) {
    if (!isRecord(item) || typeof item.transactionId !== "string") continue;
    const sender = isRecord(item.sender) ? item.sender : null;
    slots.set(item.transactionId, {
      name: typeof sender?.name === "string" && sender.name.trim() ? sender.name.trim() : null,
      photoUri: typeof sender?.photo === "string" ? readPhoto(userId, sender.photo) : null,
    });
  }
  return slots;
}

/** While the server says the feature is off (or has no such route), don't ask on every list refresh. */
export const OFF_RETRY_MS = 10 * 60_000;
let off: { userId: string; until: number } | null = null;
export const resetSenderPhotosBackoff = () => {
  off = null;
};

/** One request per 100 transactions, never one per row. Null when any of it failed. */
export async function fetchSenderSlots(userId: string, ids: readonly string[]): Promise<Map<string, SenderSlot> | null> {
  if (off?.userId === userId && Date.now() < off.until) return new Map();
  const all = new Map<string, SenderSlot>();
  for (let i = 0; i < ids.length; i += BATCH_SIZE) {
    const result = await bearerPost("/api/mobile/transactions/sender-photos", {
      transactionIds: ids.slice(i, i + BATCH_SIZE),
      have: heldVersions(userId),
    });
    if (
      result.kind === "response" &&
      (result.status === 404 || (result.status === 200 && isRecord(result.body) && result.body.enabled === false))
    ) {
      off = { userId, until: Date.now() + OFF_RETRY_MS };
      return new Map();
    }
    if (result.kind !== "response" || result.status !== 200) return null;
    const slots = readReply(userId, result.body);
    if (!slots) return null;
    for (const [id, slot] of slots) all.set(id, slot);
  }
  return all;
}
