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
  expect(handoffQuery({plan:"personal",interval:"weekly",price:"1",user_id:"other",next:"https://evil.test",utm_source:"launch"})).toBe("plan=personal&interval=weekly&utm_source=launch");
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
  // Yearly is on sale, so a stored yearly choice is kept.
  expect(parsed).toMatchObject({answers:{intent:"business"},selection:{plan:"business",interval:"yearly"},source:"marketing",paywallSeen:false});
  // Weekly is retired from sale, so a stored weekly choice is read as monthly.
  expect(parseGrowthProfile({selection:{plan:"personal",interval:"weekly"},selection_source:"marketing"})).toMatchObject({selection:{plan:"personal",interval:"monthly"}});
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
