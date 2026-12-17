import { fireEvent, render, screen } from "@testing-library/react-native";
import { Text } from "react-native";

import PayNew from "@/app/(app)/pay-new";
import { setPayConfigCache } from "@/features/pay/config-cache";
import { resetRouterMock, setParams } from "@/test/router-mock";

jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("@/api/mobile-api", () => ({
  createPayIntent: jest.fn(),
  fetchSaveOnOffer: () => Promise.resolve({ ok: true, offer: null }),
  fetchSaveOnPrefs: () => Promise.resolve({ ok: false }),
}));
jest.mock("@/features/pay/recipients", () => ({
  ...jest.requireActual("@/features/pay/recipients"),
  getTrustedRecipients: () => Promise.resolve([]),
  getRecentRecipients: () => Promise.resolve([]),
}));
jest.mock("@/features/pay/quick-contacts", () => ({ loadQuickContacts: () => Promise.resolve([]) }));
jest.mock("@/features/pay/activity", () => ({ getPaymentTemplate: () => Promise.resolve(null) }));
jest.mock("@/features/pay/payment-accounts", () => ({ loadPayableAccounts: () => Promise.resolve([{ id: "acc1", name: "MTN MoMo", provider: "mtn_momo" }]) }));
jest.mock("@/features/app-experience/PayPromptCard", () => ({ PayPromptCard: (props: { anchorY?: number | null }) => mockCard(props) }));
const mockCardProps: { anchorY?: number | null }[] = [];
const mockCard = (props: { anchorY?: number | null }) => {
  mockCardProps.push(props);
  return <Text>Express suggestion</Text>;
};

beforeEach(() => {
  resetRouterMock();
  setParams({ type: "pay_person" });
  setPayConfigCache({});
  mockCardProps.length = 0;
});
afterEach(() => setPayConfigCache(null));

it("pops Express up just below the receiver box, and steps aside once typing starts", async () => {
  await render(<PayNew />);
  const receiver = await screen.findByLabelText("Receiver");
  expect(screen.getByText("Express suggestion")).toBeTruthy();
  // Pay passes where the receiver box ends, so the pop-up floats just under it.
  expect(mockCardProps.at(-1)).toHaveProperty("anchorY");
  await fireEvent.changeText(receiver, "078");
  expect(screen.queryByText("Express suggestion")).toBeNull();
});
