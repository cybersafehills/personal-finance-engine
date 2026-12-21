import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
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
