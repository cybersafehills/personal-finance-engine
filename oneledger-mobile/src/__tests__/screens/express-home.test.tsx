import { render, screen } from "@testing-library/react-native";

import { NavigationChromeContext, type NavigationChromeValue } from "@/components/shell/NavigationChromeContext";
import { ExpressHome } from "@/features/app-experience/ExpressHome";

jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => ({ activeId: "w1", active: null, spaces: [] }) }));
jest.mock("@/features/auth/SessionProvider", () => ({ useSession: () => ({ session: null }), useSessionUserId: () => null }));
jest.mock("@/features/privacy/PrivacyProvider", () => ({ usePrivacy: () => ({ amountsHidden: false }) }));
jest.mock("@/features/pay/quick-contacts", () => ({ loadQuickContacts: async () => [] }));
jest.mock("@/features/pay/activity", () => ({ getPaymentActivity: async () => [], paymentHint: () => "" }));

const chrome: NavigationChromeValue = { compact: false, home: false, onTabs: true, payOn: true, requestsOn: false, assistedOn: false, payConfig: { pay: true } as never, configLoaded: true, keyboardHeight: 0, compactProgress: null, awayProgress: null, setCompact: () => {} };

it("leaves the page's name to the tabs' top bar instead of showing it twice", async () => {
  await render(<NavigationChromeContext.Provider value={chrome}><ExpressHome /></NavigationChromeContext.Provider>);
  expect(await screen.findByText("No payments yet")).toBeTruthy();
  expect(screen.queryByRole("header", { name: "Pay" })).toBeNull();
});
