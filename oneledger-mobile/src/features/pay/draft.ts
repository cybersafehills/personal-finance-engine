import { deviceStore } from "@/lib/device-store";

export type PaymentDraft = {
  receiver: string; name: string; amount: string; accountId: string | null;
  choice: "merchant" | "account" | "phone" | null;
  request: { fingerprint: string; key: string } | null;
};
export const DRAFT_TTL_MS = 24 * 60 * 60 * 1000;
const queues = new Map<string, Promise<unknown>>();
const keyFor = (user: string, space: string) => `ol.pay.draft.v1.${user}.${space}`;

function ordered<T>(key: string, work: () => Promise<T>): Promise<T> {
  const task = (queues.get(key) ?? Promise.resolve()).catch(() => undefined).then(work);
  queues.set(key, task);
  void task.finally(() => { if (queues.get(key) === task) queues.delete(key); }).catch(() => undefined);
  return task;
}

/** USSD may contain a PIN. Arbitrary dial codes are never persisted as drafts. */
export function safeDraft(value: unknown): value is PaymentDraft {
  if (!value || typeof value !== "object") return false;
  const d = value as PaymentDraft;
  return typeof d.receiver === "string" && d.receiver.length <= 64 && !/[*#]/.test(d.receiver)
    && typeof d.name === "string" && d.name.length <= 80
    && typeof d.amount === "string" && /^[\d,\s]{0,20}$/.test(d.amount)
    && (d.accountId === null || typeof d.accountId === "string" && d.accountId.length <= 80)
    && [null, "merchant", "account", "phone"].includes(d.choice)
    && (d.request === null || !!d.request && typeof d.request.fingerprint === "string" && d.request.fingerprint.length <= 200 && typeof d.request.key === "string" && /^[0-9a-f-]{36}$/i.test(d.request.key));
}

export function readDraft(user: string, space: string, now = Date.now(), consume = false): Promise<PaymentDraft | null> {
  const key = keyFor(user, space);
  return ordered(key, async () => {
    const raw = await deviceStore.get(key);
    if (!raw) return null;
    try {
      const v = JSON.parse(raw);
      if (typeof v.at === "number" && now >= v.at && now - v.at <= DRAFT_TTL_MS && safeDraft(v.draft)) {
        if (consume) await deviceStore.remove(key);
        return v.draft;
      }
    } catch { /* A corrupt draft is never applied. */ }
    await deviceStore.remove(key);
    return null;
  });
}

/** Atomically consume a recovery copy, so only one subsequent visit can restore it. */
export function takeDraft(user: string, space: string): Promise<PaymentDraft | null> {
  return readDraft(user, space, Date.now(), true);
}

export function writeDraft(user: string, space: string, draft: PaymentDraft, now = Date.now()): Promise<void> {
  const key = keyFor(user, space);
  return ordered(key, () => safeDraft(draft) && (draft.receiver.trim() || draft.amount.trim())
    ? deviceStore.set(key, JSON.stringify({ at: now, draft }))
    : deviceStore.remove(key));
}

export function removeDraft(user: string, space: string): Promise<void> {
  const key = keyFor(user, space);
  return ordered(key, () => deviceStore.remove(key));
}
