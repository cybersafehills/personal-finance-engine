import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import PlanAndBilling from "@/app/(app)/plan-billing";
import { connectFakeStore } from "@/test/fake-store";
import { resetRouterMock, router, setParams } from "@/test/router-mock";

// A connected store; plans-hidden.test.tsx covers having none.
jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("@/lib/config", () => ({config:{growthOnboarding:true}}));
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({useActiveSpace:()=>({activeId:"space",active:{name:"Personal",kind:"personal",role:"owner"}})}));
jest.mock("@/features/plan/queries", () => ({loadPlan:async()=>({plan:"free",trialEndsAt:null,onTrial:false}),loadCredits:async()=>null}));
let mockSource="explicit";
const mockMark=jest.fn(async()=>{});
const mockSave=jest.fn(async(_profile:unknown)=>{});
jest.mock("@/features/growth/profile",()=>({
  loadGrowthProfile:async()=>({answers:{intent:"household"},acquisition:{source:"launch"},selection:{plan:"personal",interval:mockSource==="explicit"?"weekly":"monthly"},source:mockSource,analyticsConsent:false,paywallSeen:false}),
  loadGrowthPresentation:async()=>null,
  markPaywallSeen:()=>mockMark(),saveGrowthProfile:(p:unknown)=>mockSave(p),
}));
/** Leaves nothing queued on the fake clock, or every later test waits for it. */
const realTimers = async () => {
  await screen.unmount();
  await act(async () => { jest.runOnlyPendingTimers(); });
  jest.useRealTimers();
};
beforeEach(()=>{mockSource="explicit";connectFakeStore();resetRouterMock();jest.clearAllMocks();});

it("keeps an explicit Personal choice and normalizes its retired weekly interval instead of replacing it with the household recommendation",async()=>{
  setParams({context:"onboarding",activation:"ios_tracking"});
  await render(<PlanAndBilling/>);
  await waitFor(()=>expect(screen.getByRole("radio",{name:"Monthly, $2.69 per month"}).props.accessibilityState.checked).toBe(true));
  await fireEvent.press(screen.getByRole("button",{name:"Continue with Free"}));
  await waitFor(()=>expect(mockMark).toHaveBeenCalled());
  expect(router.replace).toHaveBeenCalledWith("/shortcuts");
});
it("persists a deliberate plan change without granting access and rejects arbitrary continuation destinations",async()=>{
  setParams({context:"onboarding",activation:"https://evil.test"});
  await render(<PlanAndBilling/>);
  await waitFor(()=>expect(screen.getByRole("radio",{name:"Monthly, $2.69 per month"}).props.accessibilityState.checked).toBe(true));
  await fireEvent.press(screen.getByRole("button",{name:"For a business? See Business"}));
  expect(screen.getByRole("radio",{name:"Monthly, $9.99 per month"})).toBeChecked();
  await fireEvent.press(screen.getByRole("button",{name:"Continue with Free"}));
  await waitFor(()=>expect(mockSave).toHaveBeenCalledWith(expect.objectContaining({selection:{plan:"business",interval:"monthly"},source:"explicit"})));
  expect(router.replace).toHaveBeenCalledWith("/");
});

it("leaves the saved choice unchanged when billing is opened and closed from Settings",async()=>{
  setParams({context:"settings"});
  await render(<PlanAndBilling/>);
  await waitFor(()=>expect(screen.getByRole("button",{name:"Close plans"})).toBeTruthy());
  await fireEvent.press(screen.getByRole("button",{name:"Close plans"}));
  await waitFor(()=>expect(router.back).toHaveBeenCalled());
  expect(mockSave).not.toHaveBeenCalled();
});

it("shows yearly when the saved monthly was only our suggestion",async()=>{
  mockSource="recommended";
  setParams({context:"onboarding",activation:"ios_tracking"});
  await render(<PlanAndBilling/>);
  await waitFor(()=>expect(screen.getByRole("radio",{name:"Yearly, $26.99 per year"}).props.accessibilityState.checked).toBe(true));
});

it("opens on Personal whatever was recommended, and shows the X after 15 seconds with Continue with Free there from the start",async()=>{
  mockSource="recommended";
  setParams({context:"onboarding",activation:"first_balance"});
  jest.useFakeTimers();
  try{
    await render(<PlanAndBilling/>);
    const pass=(ms:number)=>act(async()=>{jest.advanceTimersByTime(ms);});
    await pass(0);
    expect(screen.getByRole("header",{name:"OneLedger Personal"})).toBeTruthy();
    expect(screen.queryByRole("button",{name:"Close plans"})).toBeNull();
    expect(screen.getByRole("button",{name:"Continue with Free"})).toBeTruthy();
    await pass(14_900);
    expect(screen.queryByRole("button",{name:"Close plans"})).toBeNull();
    await pass(200);
    await fireEvent.press(screen.getByRole("button",{name:"Close plans"}));
    await pass(0);
    // Closing goes on to the wallets, not straight into the app.
    expect(router.replace).toHaveBeenCalledWith("/set-balance?first=1");
  }finally{await realTimers();}
});

it("after 10 seconds on Personal a hand shows the page slides, and a touch ends it for good",async()=>{
  setParams({context:"onboarding"});
  jest.useFakeTimers();
  try{
    await render(<PlanAndBilling/>);
    const pass=(ms:number)=>act(async()=>{jest.advanceTimersByTime(ms);});
    const hint=()=>screen.queryAllByTestId("paywall-swipe-hint",{includeHiddenElements:true}).length;
    await pass(9_900);
    expect(hint()).toBe(0);
    await pass(200);
    expect(hint()).toBe(1);
    expect(screen.getByText("Slide to see Personal Plus",{includeHiddenElements:true})).toBeTruthy();
    await fireEvent(screen.getByTestId("paywall-plan-carousel"),"touchStart");
    expect(hint()).toBe(0);
    await pass(30_000);
    expect(hint()).toBe(0);
    // Still on Personal: the lean never changes the plan.
    expect(screen.getByRole("header",{name:"OneLedger Personal"})).toBeTruthy();
  }finally{await realTimers();}
});

it("shows no swipe hint and an X at once when opened from Settings",async()=>{
  setParams({context:"settings"});
  jest.useFakeTimers();
  try{
    await render(<PlanAndBilling/>);
    expect(screen.getByRole("button",{name:"Close plans"})).toBeTruthy();
    await act(async()=>{jest.advanceTimersByTime(12_000);});
    expect(screen.queryAllByTestId("paywall-swipe-hint",{includeHiddenElements:true})).toHaveLength(0);
  }finally{await realTimers();}
});

it("slides between Personal and Personal Plus on the page itself, where the hand points",async()=>{
  setParams({context:"onboarding"});
  jest.useFakeTimers();
  try{
  await render(<PlanAndBilling/>);
  await act(async()=>{jest.advanceTimersByTime(0);});
  const slide=async(dx:number,dy=0)=>{
    const page=screen.getByTestId("paywall-page");
    const at=(x:number,y:number,timestamp:number)=>({nativeEvent:{pageX:x,pageY:y,timestamp}});
    page.props.onStartShouldSetResponderCapture(at(300,400,0));
    const claimed=page.props.onMoveShouldSetResponder(at(300+dx,400+dy,16));
    if(claimed) await act(async()=>{page.props.onResponderGrant(at(300+dx,400+dy,16));page.props.onResponderRelease(at(300+dx,400+dy,32));});
    return claimed;
  };
  // Reading down the page is not a slide, and there is nothing before the first plan.
  expect(await slide(-20,-120)).toBe(false);
  await slide(120);
  expect(screen.getByRole("header",{name:"OneLedger Personal"})).toBeTruthy();
  await slide(-120);
  expect(screen.getByRole("header",{name:"OneLedger Personal Plus"})).toBeTruthy();
  await slide(120);
  expect(screen.getByRole("header",{name:"OneLedger Personal"})).toBeTruthy();
  }finally{await realTimers();}
});
