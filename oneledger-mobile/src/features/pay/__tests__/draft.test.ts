import { takeDraft, readDraft, writeDraft, removeDraft, DRAFT_TTL_MS, type PaymentDraft } from "../draft";
import { createKeyTracker } from "../key";
const mockValues = new Map<string, string>();
jest.mock("@/lib/device-store", () => ({ deviceStore: { get: async (k: string) => mockValues.get(k) ?? null, set: async (k: string, v: string) => { mockValues.set(k, v); }, remove: async (k: string) => { mockValues.delete(k); } } }));
const draft: PaymentDraft = { receiver: "0781234567", name: "Jean", amount: "5000", accountId: "account-1", choice: "phone", request: { key: "11111111-1111-4111-8111-111111111111", fingerprint: "pay_person|250781234567|account-1|5000" } };
beforeEach(() => mockValues.clear());

it("restores the same request key within the originating user and Space only", async () => {
  await writeDraft("u1", "w1", draft, 100);
  expect(await readDraft("u1", "w1", 101)).toEqual(draft);
  expect(await readDraft("u2", "w1", 101)).toBeNull();
  expect(await readDraft("u1", "w2", 101)).toBeNull();
  const tracker = createKeyTracker(); tracker.restore(draft.request!);
  expect(tracker.keyFor(draft.request!.fingerprint)).toBe(draft.request!.key);
  expect(tracker.keyFor("changed-amount")).not.toBe(draft.request!.key);
});
it("does not persist arbitrary dial codes, including codes that might contain a PIN", async () => {
  await writeDraft("u1", "w1", { ...draft, receiver: "*182*1*1234#" });
  expect(mockValues.size).toBe(0);
});
it("expires old drafts and rejects corrupt saved data", async () => {
  await writeDraft("u1", "w1", draft, 100);
  expect(await readDraft("u1", "w1", 101 + DRAFT_TTL_MS)).toBeNull();
  await writeDraft("u1", "w1", draft, 100);
  for (const key of mockValues.keys()) mockValues.set(key, "{broken");
  expect(await readDraft("u1", "w1", 101)).toBeNull();
});
it("serializes clearing behind pending saves so a completed draft cannot reappear", async () => {
  const saving = writeDraft("u1", "w1", draft);
  const clearing = removeDraft("u1", "w1");
  await Promise.all([saving, clearing]);
  expect(await readDraft("u1", "w1")).toBeNull();
});

it("allows only one reader to consume a recovery copy", async () => {
  await writeDraft("u1", "w1", draft);
  const results = await Promise.all([takeDraft("u1", "w1"), takeDraft("u1", "w1")]);
  expect(results.filter(Boolean)).toEqual([draft]);
  expect(await readDraft("u1", "w1")).toBeNull();
});
