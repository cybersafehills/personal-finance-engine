import { applyDraftAfterSignIn } from "../apply";
import { emptyDraft, loadDraft, saveDraft } from "../draft";

const mockStore = new Map<string, string>();
const mockSave = jest.fn(async (..._a: unknown[]) => {});
const mockTransfer = jest.fn(async (..._a: unknown[]) => {});
jest.mock("@/lib/device-store", () => ({ deviceStore: {
  get: async (k: string) => mockStore.get(k) ?? null,
  set: async (k: string, v: string) => { mockStore.set(k, v); },
  remove: async (k: string) => { mockStore.delete(k); },
} }));
jest.mock("@/lib/config", () => ({ config: { growthOnboarding: true } }));
jest.mock("@/api/supabase", () => ({ supabase: { auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) } } }));
jest.mock("../profile", () => ({ saveGrowthProfile: (...a: unknown[]) => mockSave(...a) }));
jest.mock("../preaccount-events", () => ({ transferPreaccountTelemetry: (...a: unknown[]) => mockTransfer(...a), clearPreaccountTelemetry: async () => {} }));
jest.mock("../telemetry", () => ({ connectGrowthTelemetry: async () => {} }));

beforeEach(() => { mockStore.clear(); mockSave.mockClear(); mockTransfer.mockClear(); });
const fresh = { step: "profile" } as never;

it("someone who skipped every question but agreed on the account step has that saved, with their queued events", async () => {
  await saveDraft({ ...emptyDraft(Date.now()), step: "account", introSkipped: true, introSkippedFrom: "welcome", analyticsConsent: true, selection: { plan: "personal", interval: "monthly" } });
  await applyDraftAfterSignIn(fresh, "u1");
  expect(mockSave).toHaveBeenCalledWith(expect.objectContaining({ answers: {}, analyticsConsent: true }), "u1");
  expect(mockTransfer).toHaveBeenCalledWith("u1", true);
  expect(await loadDraft()).toBeNull();
});

it("with nothing answered and no agreement, nothing is saved", async () => {
  await saveDraft({ ...emptyDraft(Date.now()), step: "account", introSkipped: true });
  await applyDraftAfterSignIn(fresh, "u1");
  expect(mockSave).not.toHaveBeenCalled();
  expect(await loadDraft()).toBeNull();
});
