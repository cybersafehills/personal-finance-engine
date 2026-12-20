import { emptyGrowthProfile, loadGrowthProfile, saveGrowthProfile } from "../profile";
import type { GrowthProfile } from "../../../../../web/shared/growth-profile";

const mockIdentity={id:"account-a"};
const mockGetUser=jest.fn(async()=>({data:{user:{...mockIdentity}}}));
const mockRpc=jest.fn(async(_name:string,_args:unknown)=>({error:null}));
jest.mock("@/features/growth/telemetry",()=>({connectGrowthTelemetry:async()=>()=>{}}));
jest.mock("@/lib/device-store",()=>({deviceStore:{get:async()=>null,set:async()=>{},remove:async()=>{}}}));
jest.mock("@/api/supabase",()=>({supabase:{
  auth:{getUser:()=>mockGetUser()},
  from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:{user_id:"account-a",answers:{intent:"household"},selection:{plan:"personal",interval:"weekly"},selection_source:"explicit"},error:null})})})}),
  rpc:(name:string,args:unknown)=>mockRpc(name,args),
}}));
const profile:GrowthProfile={userId:"account-a",answers:{intent:"household"},acquisition:{},selection:{plan:"personal",interval:"weekly"},source:"explicit",analyticsConsent:false,paywallSeen:false};
beforeEach(()=>{mockIdentity.id="account-a";mockRpc.mockClear();});

it("binds loaded preferences to their owning account",async()=>{
  expect(await loadGrowthProfile()).toMatchObject({userId:"account-a",selection:{plan:"personal",interval:"monthly"}});
});
it("does not save stale preferences into a newly selected account",async()=>{
  mockIdentity.id="account-b";
  await expect(saveGrowthProfile(profile)).rejects.toThrow("Account changed");
  expect(mockRpc).not.toHaveBeenCalled();
});
it("sends the original account identity to the server and never supplies a purchase amount",async()=>{
  await saveGrowthProfile(profile);
  expect(mockRpc).toHaveBeenCalledWith("save_onboarding_growth",expect.objectContaining({p_expected_user:"account-a",p_selection:{plan:"personal",interval:"weekly"}}));
  expect(JSON.stringify(mockRpc.mock.calls)).not.toMatch(/amount|price|entitlement/);
});

it("uses the session's user instead of asking the auth server again",async()=>{
  mockGetUser.mockClear();
  expect(await loadGrowthProfile("account-a")).toMatchObject({userId:"account-a"});
  expect(mockGetUser).not.toHaveBeenCalled();
});
it("gives up with a retryable error instead of loading forever",async()=>{
  jest.useFakeTimers();
  mockGetUser.mockImplementationOnce(()=>new Promise(()=>{}));
  const pending=loadGrowthProfile();
  jest.advanceTimersByTime(15_000);
  await expect(pending).rejects.toThrow("Couldn't load your preferences");
  jest.useRealTimers();
});
it("offers blank choices to someone who skipped onboarding",()=>{
  expect(emptyGrowthProfile("account-a")).toMatchObject({userId:"account-a",selection:null,analyticsConsent:false});
});
