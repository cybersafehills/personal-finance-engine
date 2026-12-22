import { Dimensions } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import PlanAndBilling from "@/app/(app)/plan-billing";
import { Paywall } from "@/features/plan/Paywall";
import { resetLocaleForTests, setLocale } from "@/i18n";
import { connectFakeStore } from "@/test/fake-store";
import { resetRouterMock, router } from "@/test/router-mock";

// Business needs an organization Space, and Personal Plus must not be one: said before Subscribe.
type S = { id: string; name: string; kind: string; role: string };
const personal: S = { id: "p", name: "Personal", kind: "personal", role: "owner" };
const shop: S = { id: "o1", name: "Shop", kind: "organization", role: "owner" };
const cafe: S = { id: "o2", name: "Cafe", kind: "organization", role: "owner" };
const theirs: S = { id: "o3", name: "Theirs", kind: "organization", role: "admin" };

let mockSpaces: S[] = [];
let mockInitial = "p";
jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("@/features/plan/queries", () => ({ loadPlan: async () => ({ plan: "free", storedPlan: "free", granted: null, trialEndsAt: null, onTrial: false }), loadCredits: async () => null }));
jest.mock("@/features/spaces/ActiveSpaceProvider", () => {
  const { useSyncExternalStore } = jest.requireActual("react");
  let id: string | null = null;
  const listeners = new Set<() => void>();
  return {
    reset: () => { id = null; },
    useActiveSpace: () => {
      const now = useSyncExternalStore((l: () => void) => { listeners.add(l); return () => listeners.delete(l); }, () => id ?? mockInitial);
      return { spaces: mockSpaces, active: mockSpaces.find((s) => s.id === now) ?? null, activeId: now, setActive: (next: string) => { id = next; listeners.forEach((l) => l()); } };
    },
  };
});

const IPHONE = { width: 390, height: 844, scale: 3, fontScale: 1 };
const original = Dimensions.get("window");
afterAll(() => Dimensions.set({ window: original, screen: original }));
let store: ReturnType<typeof connectFakeStore>;
beforeEach(() => {
  resetRouterMock(); store = connectFakeStore(); Dimensions.set({ window: IPHONE, screen: IPHONE });
  mockInitial = "p"; mockSpaces = [personal];
  jest.requireMock("@/features/spaces/ActiveSpaceProvider").reset();
});
afterEach(() => resetLocaleForTests());

const business = async (page = <PlanAndBilling />) => {
  await render(page);
  await fireEvent.press(screen.getByRole("button", { name: /See Business|Voir Business/ }));
};

it("explains Business before Subscribe and offers to create an organization Space", async () => {
  await business();
  expect(screen.getByText(/Business is for an organization Space, and you don't have one yet/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Continue with Business" })).toBeNull();
  // The price stays in view.
  expect(screen.getByRole("radio", { name: "Monthly, $9.99 per month" })).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Create an organization Space" }));
  expect(router.push).toHaveBeenCalledWith({ pathname: "/create-space", params: { kind: "organization", from: "plans" } });
});

it("switches to the organization Space they own, then lets them buy Business for it", async () => {
  mockSpaces = [personal, theirs, shop];
  await business();
  await fireEvent.press(screen.getByRole("button", { name: "Switch to Shop" }));
  expect(screen.queryByTestId("paywall-space-note")).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "Continue with Business" }));
  await act(async () => { await fireEvent.press(screen.getByRole("button", { name: "Subscribe to Business" })); });
  expect(store.purchase).toHaveBeenCalledWith({ plan: "business", interval: "yearly" }, "o1");
});

it("lets someone with several organization Spaces choose", async () => {
  mockSpaces = [personal, shop, cafe];
  await business();
  await fireEvent.press(screen.getByRole("button", { name: "Choose a Space" }));
  await fireEvent.press(screen.getByRole("button", { name: "Cafe" }));
  expect(screen.getByRole("button", { name: "Continue with Business" })).toBeTruthy();
});

it("explains Personal Plus in an organization Space, and leaves Personal alone", async () => {
  mockSpaces = [personal, shop]; mockInitial = "o1";
  await render(<PlanAndBilling />);
  expect(screen.getByRole("button", { name: "Continue with Business" })).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "See the personal plans" }));
  expect(screen.getByRole("button", { name: "Continue with Personal" })).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Show Personal Plus" }));
  expect(screen.getByText(/Personal Plus is for a personal or household Space/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Switch to Personal" })).toBeTruthy();
});

it("only explains during setup, where a Space can't be created yet", async () => {
  await business(<Paywall setup={{ onBack: jest.fn(), onDone: async () => null }} />);
  expect(screen.getByText(/Finish setup first, then create one in More/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: /organization Space|Continue with Business/ })).toBeNull();
  expect(screen.getByRole("button", { name: "Continue with Free" })).toBeTruthy();
});

it("says it in French", async () => {
  setLocale("fr", { persist: false });
  await business();
  expect(screen.getByText(/Business est réservé à un Espace d'organisation/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Créer un Espace d'organisation" })).toBeTruthy();
});
