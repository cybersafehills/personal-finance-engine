import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import RequestPay from "@/app/(app)/request-pay";
import { resetRouterMock, router, setParams } from "@/test/router-mock";

const mockPrepare = jest.fn();
let mockKey = 0;
jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("expo-crypto", () => ({ randomUUID: () => `key-${++mockKey}` }));
jest.mock("@/lib/config", () => ({ config: { apiBaseUrl: "https://app.example.test" } }));
jest.mock("@/api/mobile-api", () => ({ preparePaymentRequest: (...a: unknown[]) => mockPrepare(...a) }));

const token = "b".repeat(64);
beforeEach(() => {
  resetRouterMock();
  setParams({});
  mockPrepare.mockReset();
  mockKey = 0;
});

it("refuses anything that isn't our request link without calling the server", async () => {
  await render(<RequestPay />);
  await fireEvent.changeText(screen.getByLabelText("Request link"), "https://evil.example/r/" + token);
  await fireEvent.press(screen.getByRole("button", { name: "Review payment" }));
  expect(screen.getByText("That isn't a OneLedger payment request link.")).toBeTruthy();
  expect(mockPrepare).not.toHaveBeenCalled();
});

it("prepares a draft, keeps the same id on retry and opens the usual review", async () => {
  mockPrepare.mockResolvedValueOnce({ ok: false, message: "Couldn't load." }).mockResolvedValueOnce({ ok: true, intent: { id: "intent-1" } });
  await render(<RequestPay />);
  await fireEvent.changeText(screen.getByLabelText("Request link"), `https://app.example.test/r/${token}`);
  await fireEvent.press(screen.getByRole("button", { name: "Review payment" }));
  await screen.findByText("Couldn't load.");
  await fireEvent.press(screen.getByRole("button", { name: "Review payment" }));
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith({ pathname: "/pay/[id]", params: { id: "intent-1" } }));
  expect(mockPrepare.mock.calls).toEqual([[token, "key-1"], [token, "key-1"]]);
});

it("never prepares anything just because a scanned link opened it", async () => {
  setParams({ token });
  await render(<RequestPay />);
  expect(screen.getByRole("button", { name: "Review payment" })).toBeTruthy();
  expect(mockPrepare).not.toHaveBeenCalled();
});
