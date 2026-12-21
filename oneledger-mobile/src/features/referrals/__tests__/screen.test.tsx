import { render, screen } from "@testing-library/react-native";

import Referrals from "@/app/(app)/referrals";
import { resetLocaleForTests } from "@/i18n";

import { parseReferralSummary } from "../../../../../web/shared/referrals";

const mockSummary = () => parseReferralSummary({
  available: true, campaign: "Credits", code: "K7MP2QXR",
  offer: { reward: "credits", credits: 25, credit_days: 180, max_rewards: 10, qualify_transactions: 5, qualify_active_days: 3, qualify_within_days: 30, claim_window_days: 14 },
}, null);
jest.mock("@/hooks/useQuery", () => ({ useQuery: () => ({ data: mockSummary(), loading: false, error: null, refresh: jest.fn() }) }));
jest.mock("@/features/more/flags-cache", () => ({ useMoreFlags: () => ({ referrals: true }) }));
jest.mock("@/api/mobile-api", () => ({ fetchMoreFlags: jest.fn(() => new Promise(() => undefined)) }));
jest.mock("@/features/referrals/actions", () => ({ loadReferrals: jest.fn(), applyReferral: jest.fn() }));

jest.mock("expo-router", () => ({ router: { canGoBack: () => true, replace: jest.fn() }, useLocalSearchParams: () => ({}), Redirect: () => null, Stack: { Screen: () => null } }));

afterEach(() => resetLocaleForTests());

test("a credits offer is shown in French, with no free days", async () => {
  resetLocaleForTests("fr");
  await render(<Referrals />);
  expect(screen.getByText("Recevez 25 crédits OneLedger par ami")).toBeTruthy();
  expect(screen.getByText("Les crédits sont ajoutés")).toBeTruthy();
  expect(screen.queryByText(/VIP|free days are added/)).toBeNull();
});

test("and in English otherwise", async () => {
  await render(<Referrals />);
  expect(screen.getByText("Get 25 OneLedger Credits per friend")).toBeTruthy();
  expect(screen.getByText("The credits are added")).toBeTruthy();
});
