import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react-native";

import { PaymentUpdateCard } from "@/features/pay/PaymentUpdateCard";
import { clearPaymentUpdate, SENT_SHOWN_MS, useFinishAtHome } from "@/features/pay/payment-update";
import { resetRouterMock, router } from "@/test/router-mock";

const mockFetch = jest.fn();
let mockUser: string | null = "u1";
let mockSpace: string | null = "s1";
jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("@/api/mobile-api", () => ({ fetchPayIntent: (id: string) => mockFetch(id) }));
jest.mock("@/features/auth/SessionProvider", () => ({ useSessionUserId: () => mockUser }));
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => ({ activeId: mockSpace }) }));

const answer = (over: Record<string, unknown> = {}) => ({ ok: true, intent: {
  id: "i1", state: "awaiting_verification", currency: "RWF", amountMinor: 5000, recipientName: "Jean", merchantCode: null,
  updatedAt: new Date(Date.now() - 1000).toISOString(), verified: false, instruction: null, ...over } });

async function finish(id: string | null) {
  const { result } = await renderHook(() => useFinishAtHome());
  await act(async () => result.current(id));
}

beforeEach(async () => {
  resetRouterMock();
  mockFetch.mockReset().mockResolvedValue(answer());
  mockUser = "u1";
  mockSpace = "s1";
  await act(async () => clearPaymentUpdate());
});

// A sent payment leaves its 30-second timer running.
afterEach(async () => { await act(async () => clearPaymentUpdate()); });

it("shows nothing until a payment was handed to the dialer", async () => {
  await render(<PaymentUpdateCard />);
  expect(screen.queryByTestId("payment-update-card")).toBeNull();
});

it("goes Home and says it is waiting, never that money was sent", async () => {
  await finish("i1");
  expect(router.dismissTo).toHaveBeenCalledWith("/");
  await render(<PaymentUpdateCard />);
  expect(await screen.findByText("Waiting for confirmation")).toBeTruthy();
  expect(screen.queryByText("Money sent")).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "View payment" }));
  expect(router.push).toHaveBeenCalledWith({ pathname: "/pay/[id]", params: { id: "i1" } });
});

it("says money sent only once the provider confirmed it", async () => {
  mockFetch.mockResolvedValue(answer({ state: "successful", verified: true }));
  await finish("i1");
  await render(<PaymentUpdateCard />);
  expect(await screen.findByText("Money sent")).toBeTruthy();
  expect(screen.getByText(/5,000 RWF to Jean/)).toBeTruthy();
});

it("says so when it failed", async () => {
  mockFetch.mockResolvedValue(answer({ state: "failed" }));
  await finish("i1");
  await render(<PaymentUpdateCard />);
  expect(await screen.findByText("Payment didn't go through")).toBeTruthy();
});

it("asks what happened when no message arrives", async () => {
  mockFetch.mockResolvedValue(answer({ updatedAt: new Date(Date.now() - 120_000).toISOString() }));
  await finish("i1");
  await render(<PaymentUpdateCard />);
  expect(await screen.findByText("Still waiting?")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Tell us what happened" })).toBeTruthy();
});

it("makes no claim about an eKash payment, which it cannot follow", async () => {
  await finish(null);
  await render(<PaymentUpdateCard />);
  expect(await screen.findByText("Finish on your phone's screen")).toBeTruthy();
  expect(mockFetch).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole("button", { name: "Close this payment update" }));
  await waitFor(() => expect(screen.queryByTestId("payment-update-card")).toBeNull());
});

it.each([["person", () => { mockUser = "u2"; }], ["Space", () => { mockSpace = "s2"; }]])("is never shown to another %s", async (_what, change) => {
  await finish("i1");
  change();
  await render(<PaymentUpdateCard />);
  expect(screen.queryByTestId("payment-update-card")).toBeNull();
  expect(mockFetch).not.toHaveBeenCalled();
});

describe("closing by itself", () => {
  const settle = async (state: string) => {
    mockFetch.mockResolvedValue(answer({ state, verified: state === "successful" }));
    await finish("i1");
    const view = await render(<PaymentUpdateCard />);
    await act(async () => { await jest.advanceTimersByTimeAsync(0); });
    return view;
  };
  beforeEach(() => jest.useFakeTimers());
  afterEach(async () => { await act(async () => clearPaymentUpdate()); jest.useRealTimers(); });

  it("counts 30 seconds around the close button once the money is sent, then closes", async () => {
    expect(SENT_SHOWN_MS).toBe(30_000);
    await settle("successful");
    expect(screen.getByText("Money sent")).toBeTruthy();
    expect(screen.getByTestId("countdown-ring", { includeHiddenElements: true })).toBeTruthy();
    await act(async () => { await jest.advanceTimersByTimeAsync(29_000); });
    expect(screen.getByText("Money sent")).toBeTruthy();
    await act(async () => { await jest.advanceTimersByTimeAsync(1_000); });
    expect(screen.queryByTestId("payment-update-card")).toBeNull();
  });

  it("keeps the same 30 seconds when Home is drawn again, as on a change of tab or style", async () => {
    const view = await settle("successful");
    await act(async () => { await jest.advanceTimersByTimeAsync(20_000); });
    await view.unmount();
    await render(<PaymentUpdateCard />);
    await act(async () => { await jest.advanceTimersByTimeAsync(10_000); });
    expect(screen.queryByTestId("payment-update-card")).toBeNull();
  });

  it.each(["failed", "awaiting_verification"])("never closes a %s payment by itself", async (state) => {
    await settle(state);
    expect(screen.queryByTestId("countdown-ring", { includeHiddenElements: true })).toBeNull();
    await act(async () => { await jest.advanceTimersByTimeAsync(60_000); });
    expect(screen.getByTestId("payment-update-card")).toBeTruthy();
  });
});
