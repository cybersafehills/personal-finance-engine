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
jest.mock("@/features/app-experience/PayPromptCard", () => ({ PayPromptCard: (props: { anchor?: unknown }) => mockCard(props) }));
const mockCard = jest.fn((_props: { anchor?: unknown }) => <Text>Express suggestion</Text>);

beforeEach(() => {
  resetRouterMock();
  setParams({ type: "pay_person" });
  setPayConfigCache({});
});
afterEach(() => setPayConfigCache(null));

it("offers the Express pop-up on an untouched form and takes it away once typing starts", async () => {
  await render(<PayNew />);
  const receiver = await screen.findByLabelText("Receiver");
  // One suggestion only, and it is told where the receiver box is.
  expect(screen.getAllByText("Express suggestion")).toHaveLength(1);
  expect(mockCard.mock.lastCall?.[0].anchor).toEqual({ current: expect.anything() });
  await fireEvent.changeText(receiver, "078");
  expect(screen.queryByText("Express suggestion")).toBeNull();
});
