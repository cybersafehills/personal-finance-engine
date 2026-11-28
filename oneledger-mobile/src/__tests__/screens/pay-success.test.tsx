import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Share } from "react-native";

import PayReview from "@/app/(app)/pay/[id]";
import { resetRouterMock, router, setParams } from "@/test/router-mock";

const mockFetch = jest.fn(), mockLinked = jest.fn(), mockTxn = jest.fn(), mockOptions = jest.fn(), mockCorrect = jest.fn();
jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("@/api/mobile-api", () => ({ fetchPayIntent: () => mockFetch(), recordPayHandoff: jest.fn(), settlePayIntent: jest.fn() }));
jest.mock("@/features/pay/linked", () => ({ getLinkedTransactionId: (id: string) => mockLinked(id) }));
jest.mock("@/features/transactions/queries", () => ({ getTransactionById: (id: string) => mockTxn(id) }));
jest.mock("@/features/categories/queries", () => ({ getCategoryOptions: () => mockOptions() }));
jest.mock("@/features/review/actions", () => ({ ...jest.requireActual("@/features/review/actions"), correctCategory: (...a: unknown[]) => mockCorrect(...a) }));

const done = (over: Record<string, unknown> = {}) => ({
  ok: true,
  intent: { id: "i9", state: "successful", paymentType: "pay_person", provider: "mtn", currency: "RWF", amountMinor: 5000, recipientName: "Jean", recipientMasked: null, recipientMsisdn: "250788123456", merchantCode: null, expiresAt: null, updatedAt: "2026-11-28T08:00:00Z", verified: true, instruction: null, ...over },
});

beforeEach(() => {
  resetRouterMock();
  setParams({ id: "i9" });
  mockFetch.mockReset().mockResolvedValue(done());
  mockLinked.mockReset().mockResolvedValue("t1");
  mockTxn.mockReset().mockResolvedValue({ id: "t1", category: null });
  mockOptions.mockReset().mockResolvedValue(["Food", "Transport", "Utilities"]);
  mockCorrect.mockReset().mockResolvedValue({ ruleSaved: null });
});

it("files the matched transaction under a category from the platform, this one only", async () => {
  await render(<PayReview />);
  await fireEvent.press(await screen.findByRole("button", { name: "Transport" }));
  await waitFor(() => expect(mockCorrect).toHaveBeenCalledWith("t1", "Transport", null, false));
  expect(await screen.findByRole("button", { name: "Transport, selected" })).toBeTruthy();
});

it("offers no categories while the payment isn't matched to a transaction", async () => {
  mockLinked.mockResolvedValue(null);
  await render(<PayReview />);
  expect(await screen.findByText(/once this payment appears in Transactions/)).toBeTruthy();
  expect(screen.queryByText("Add to expense category")).toBeNull();
});

it("shares a summary that says it is not a provider receipt, and closes with Done", async () => {
  const share = jest.spyOn(Share, "share").mockResolvedValue({ action: Share.sharedAction, activityType: undefined });
  await render(<PayReview />);
  await fireEvent.press(await screen.findByRole("button", { name: "Share" }));
  expect((share.mock.calls[0][0] as { message: string }).message).toMatch(/Money sent: 5,000 RWF[\s\S]*not a provider receipt/);
  await fireEvent.press(screen.getByRole("button", { name: "Done" }));
  expect(router.back).toHaveBeenCalled();
  share.mockRestore();
});

it("gets the pop-up out of the way before opening more categories", async () => {
  await render(<PayReview />);
  await fireEvent.press(await screen.findByRole("button", { name: "More" }));
  expect(router.push).toHaveBeenLastCalledWith({ pathname: "/category/[id]", params: { id: "t1" } });
  expect(screen.queryByTestId("status-tick")).toBeNull();
});

it("shows no 'In progress' badge behind a payment that went through", async () => {
  await render(<PayReview />);
  await screen.findByTestId("status-tick");
  expect(screen.queryByText("In progress")).toBeNull();
});

it.each(["awaiting_verification", "failed", "draft"])("never shows the pop-up for a %s payment", async (state) => {
  mockFetch.mockResolvedValue(done({ state, verified: false }));
  await render(<PayReview />);
  await screen.findByText(/Jean · 078 812 3456/);
  expect(screen.queryByTestId("status-tick")).toBeNull();
  expect(mockLinked).not.toHaveBeenCalled();
});
