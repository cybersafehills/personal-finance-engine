import { activationTasks, handoffQuery, parseGrowthProfile, parseSelection } from "../../../../../web/shared/growth-profile";
import { clearDraft, emptyDraft, loadDraft, saveDraft, updateDraft } from "../draft";
import { nextStep, previousStep, questionOrder, orderedSteps } from "../flow";

const mockStore = new Map<string,string>();
jest.mock("@/lib/device-store", () => ({deviceStore:{
  get: async(k:string) => mockStore.get(k) ?? null,
  set: async(k:string,v:string) => {mockStore.set(k,v);},
  remove: async(k:string) => {mockStore.delete(k);},
}}));
beforeEach(() => mockStore.clear());

it("serializes draft writes and preserves explicit provenance and consent on relaunch", async () => {
  const now=Date.now(); const original=emptyDraft(now);
  const first=updateDraft(original,{answers:{intent:"household"}},now);
  const second=updateDraft(first,{selection:{plan:"personal",interval:"weekly"},selectionSource:"explicit",analyticsConsent:true},now+1);
  await Promise.all([saveDraft(first),saveDraft(second)]);
  expect(await loadDraft(now+2)).toMatchObject({selection:{plan:"personal",interval:"weekly"},selectionSource:"explicit",analyticsConsent:true});
  await clearDraft(); expect(await loadDraft(now+2)).toBeNull();
});
it("validates cross-platform handoff without trusting price, identity or redirect", () => {
  expect(handoffQuery({plan:"personal",interval:"weekly",price:"1",user_id:"other",next:"https://evil.test",utm_source:"launch"})).toBe("plan=personal&interval=monthly&utm_source=launch");
  expect(parseSelection({plan:"business",interval:"weekly"})).toEqual({plan:"business",interval:"monthly"});
  expect(parseSelection({plan:"admin",interval:"monthly"})).toBeNull();
  expect(handoffQuery({plan:["vip"],interval:"monthly",utm_campaign:"private@example.test"})).toBe("");
});
it("uses only real completion facts to suppress activation tasks", () => {
  const answers={intent:"personal_finances" as const,providers:["mtn_momo"],goals:["save_more"]};
  expect(activationTasks(answers,{wallets:0,transactions:0,budgets:0,goals:0})[0].title).toBe("Add your first wallet");
  expect(activationTasks(answers,{wallets:1,transactions:0,budgets:0,goals:0})[0].title).toBe("Record your first transaction");
  expect(activationTasks(answers,{wallets:1,transactions:1,budgets:1,goals:1})).toEqual([]);
});
it("sanitizes stored profiles and never treats a selection as a subscription", () => {
  const parsed=parseGrowthProfile({answers:{intent:"business",secret:"password"},selection:{plan:"business",interval:"yearly"},selection_source:"marketing",analytics_consent:false});
  expect(parsed).toMatchObject({answers:{intent:"business"},selection:{plan:"business",interval:"yearly"},source:"marketing",paywallSeen:false});
  expect(parsed).not.toHaveProperty("entitlements");
});

it("allows only known optional-question permutations and preserves required stage boundaries", () => {
  const order=questionOrder(["goals","challenges","habits","providers"]);
  expect(nextStep("intent",{intent:"personal_finances"},{signedIn:false},order)).toBe("goals");
  expect(previousStep("challenges",{intent:"personal_finances"},{signedIn:false},order)).toBe("goals");
  expect(orderedSteps(order).slice(0,3).map(s=>s.id)).toEqual(["welcome","value","intent"]);
  expect(orderedSteps(order).slice(-3).map(s=>s.id)).toEqual(["account","verify","preferences"]);
  expect(questionOrder(["account","goals","goals","evil"])).toEqual(["challenges","goals","habits","providers"]);
});
it("keeps the approved ordering snapshot when an interrupted flow resumes",async()=>{
  const now=Date.now();
  await saveDraft({...emptyDraft(now),answers:{intent:"household"},step:"goals",questionOrder:["goals","challenges","habits","providers"],configurationId:"00000000-0000-4000-8000-000000000001"});
  expect(await loadDraft(now+1)).toMatchObject({step:"goals",questionOrder:["goals","challenges","habits","providers"]});
});

it("keeps the screen a skip came from, and only a real one", async () => {
  const { parseDraft } = jest.requireActual("../draft");
  const now = Date.now();
  expect(parseDraft(JSON.stringify({ ...emptyDraft(now), introSkipped: true, introSkippedFrom: "value" }), now).introSkippedFrom).toBe("value");
  expect(parseDraft(JSON.stringify({ ...emptyDraft(now), introSkipped: true, introSkippedFrom: "account" }), now).introSkippedFrom).toBeUndefined();
});

it("a consent given on another screen is saved and handed to whoever holds the draft", async () => {
  const { onDraftConsent, setDraftConsent } = jest.requireActual("../draft");
  const now = Date.now();
  await saveDraft({ ...emptyDraft(now), step: "account", answers: { intent: "household" } });
  const heard: boolean[] = [];
  const stop = onDraftConsent((given: boolean) => heard.push(given));
  await setDraftConsent(true, now + 1);
  stop();
  await setDraftConsent(false, now + 2);
  expect(heard).toEqual([true]);
  expect(await loadDraft(now + 3)).toMatchObject({ step: "account", answers: { intent: "household" }, analyticsConsent: false });
});
