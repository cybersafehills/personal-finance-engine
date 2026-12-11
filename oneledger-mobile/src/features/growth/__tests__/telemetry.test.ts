import { connectGrowthTelemetry, disconnectGrowthTelemetry } from "../telemetry";
import { trackGrowth } from "../analytics";
import { growthQueueStore } from "../storage";

const mockStore = new Map<string,string>();
const mockUser = {id:"account-a"};
const mockRpc = jest.fn();
jest.mock("@/api/supabase",()=>({supabase:{auth:{getUser:async()=>({data:{user:{...mockUser}}})},rpc:(...args:unknown[])=>mockRpc(...args)}}));
jest.mock("@/lib/device-store",()=>({deviceStore:{get:async(k:string)=>mockStore.get(k)??null,set:async(k:string,v:string)=>{mockStore.set(k,v);},remove:async(k:string)=>{mockStore.delete(k);}}}));
const settle = async()=>{for(let i=0;i<30;i++) await Promise.resolve();};
beforeEach(()=>{mockStore.clear();mockRpc.mockReset();mockRpc.mockResolvedValue({error:null});mockUser.id="account-a";});
afterEach(()=>disconnectGrowthTelemetry());

it("keeps failed deliveries in an account-bound queue and retries with the same event id",async()=>{
  mockRpc.mockResolvedValueOnce({error:{message:"offline"}});
  await connectGrowthTelemetry("account-a",true);
  trackGrowth("paywall_viewed",{context:"onboarding"},"stable-view");
  await settle();
  expect(await growthQueueStore.get("growth.events.account-a")).toContain("stable-view");
  await connectGrowthTelemetry("account-a",true); await settle();
  expect(mockRpc).toHaveBeenLastCalledWith("record_growth_events",expect.objectContaining({p_expected_user:"account-a",p_events:[expect.objectContaining({eventId:"stable-view"})]}));
  expect(await growthQueueStore.get("growth.events.account-a")).toBeNull();
});
it("never delivers one account's queued events under another account",async()=>{
  mockUser.id="account-b";
  await connectGrowthTelemetry("account-a",true);
  trackGrowth("paywall_viewed",{},"private-a"); await settle();
  expect(mockRpc).not.toHaveBeenCalled();
  expect(await growthQueueStore.get("growth.events.account-a")).toContain("private-a");
  expect(await growthQueueStore.get("growth.events.account-b")).toBeNull();
});
it("withdrawal clears the queued events and detaches the collector",async()=>{
  mockRpc.mockResolvedValue({error:{message:"offline"}});
  await connectGrowthTelemetry("account-a",true);
  trackGrowth("paywall_viewed",{},"before-withdrawal");
  await connectGrowthTelemetry("account-a",false); await settle();
  const count=mockRpc.mock.calls.length;
  trackGrowth("paywall_viewed",{},"after-withdrawal"); await settle();
  expect(await growthQueueStore.get("growth.events.account-a")).toBeNull();
  expect(mockRpc).toHaveBeenCalledTimes(count);
});
