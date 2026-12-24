import { StyleSheet } from "react-native";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import CheckMessage from "@/app/(app)/check-message";
import { MessageCheckRows } from "@/features/message-checks/MessageCheckRows";
import { resetRouterMock, router } from "@/test/router-mock";

const mockRpc = jest.fn();
let mockReduced = false;
let mockHidden = false;
jest.mock("expo-router", () => {
  const actual = jest.requireActual("@/test/router-mock");
  return { ...actual, useLocalSearchParams: () => ({ id: "c1" }) };
});
let mockUuid = 0;
jest.mock("expo-crypto", () => ({ randomUUID: () => `id-${++mockUuid}` }));
jest.mock("@/api/supabase", () => ({ supabase: { rpc: (...args: unknown[]) => mockRpc(...args) } }));
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => ({ activeId: "w1" }) }));
jest.mock("@/features/auth/SessionProvider", () => ({ useSessionUserId: () => "u1" }));
jest.mock("@/features/privacy/PrivacyProvider", () => ({ usePrivacy: () => ({ amountsHidden: mockHidden }) }));
jest.mock("@/motion/preferences", () => ({ ...jest.requireActual("@/motion/preferences"), useMotionReduced: () => mockReduced }));
const mockAccounts = jest.fn();
jest.mock("@/features/manual/actions", () => ({ listManualAccounts: () => mockAccounts() }));

const momo = { id: "a1", name: "MTN MoMo", workspaceId: "w1", currency: "RWF" };
const airtel = { id: "a2", name: "Airtel Money", workspaceId: "w1", currency: "RWF" };
const row = (over = {}) => ({
  id: "c1", account_id: "a1", reason: "unclear_details", amount_rwf: "5000", direction: "out",
  counterparty_name: "Jane Doe", occurred_at: "2026-12-01T08:00:00Z", message: "5000 RWF has been successfully sent to Jane Doe", ...over,
});
let rows: unknown[];
let failWith: string | null;
const answers = () => mockRpc.mock.calls.filter(([name]) => name !== "list_message_checks");

beforeEach(() => {
  resetRouterMock();
  rows = [row()];
  failWith = null;
  mockReduced = false;
  mockHidden = false;
  mockAccounts.mockReset().mockResolvedValue([momo]);
  mockRpc.mockReset().mockImplementation(async (name: string) =>
    name === "list_message_checks" ? { data: rows, error: null } : { data: null, error: failWith ? { message: failWith } : null });
});

describe("red rows on Home", () => {
  it("draws nothing when there is nothing to check, or when it cannot be loaded", async () => {
    rows = [];
    const first = await render(<MessageCheckRows />);
    await waitFor(() => expect(mockRpc).toHaveBeenCalledWith("list_message_checks", { p_workspace_id: "w1" }));
    expect(screen.queryByTestId("message-check-row")).toBeNull();
    await first.unmount();
    mockRpc.mockResolvedValue({ data: null, error: { message: "down" } });
    await render(<MessageCheckRows />);
    expect(screen.queryByTestId("message-check-row")).toBeNull();
  });

  it("shows at most two, blinking a limited number of times, and opens the check", async () => {
    rows = [row(), row({ id: "c2" }), row({ id: "c3" })];
    await render(<MessageCheckRows />);
    const shown = await screen.findAllByTestId("message-check-row");
    expect(shown).toHaveLength(2);
    expect(StyleSheet.flatten(shown[0].props.style)?.animationIterationCount).not.toBe("infinite");
    await fireEvent.press(screen.getAllByRole("button", { name: "Check a message about Jane Doe" })[0]);
    expect(router.push).toHaveBeenCalledWith({ pathname: "/check-message", params: { id: "c1" } });
  });

  it("hides the amount in privacy mode", async () => {
    mockHidden = true;
    await render(<MessageCheckRows />);
    expect(await screen.findByText("••••••")).toBeTruthy();
    expect(screen.queryByText(/5,000/)).toBeNull();
  });
});

describe("the check screen", () => {
  it("records only what the person confirms", async () => {
    await render(<CheckMessage />);
    await fireEvent.changeText(await screen.findByLabelText("Amount (RWF)"), "4500");
    expect(answers()).toEqual([]);
    await fireEvent.press(screen.getByText("Yes, record it"));
    await waitFor(() => expect(answers()).toHaveLength(1));
    expect(answers()[0]).toEqual(["record_message_check", expect.objectContaining({ p_id: "c1", p_account_id: "a1", p_direction: "out", p_amount_minor: 4500, p_counterparty_name: "Jane Doe" })]);
  });

  it("sends the same ids when a failed save is tried again", async () => {
    failWith = "network";
    await render(<CheckMessage />);
    await fireEvent.press(await screen.findByText("Yes, record it"));
    await screen.findByText("Couldn't save that. Try again.");
    await fireEvent.press(screen.getByText("Yes, record it"));
    await waitFor(() => expect(answers()).toHaveLength(2));
    expect(answers()[1]).toEqual(answers()[0]);
  });

  it.each([["It did not go through", "not_completed"], ["Not a transaction", "not_transaction"]])("%s records nothing", async (label, answer) => {
    await render(<CheckMessage />);
    await fireEvent.press(await screen.findByText(label));
    await waitFor(() => expect(answers()).toEqual([["dismiss_message_check", { p_id: "c1", p_answer: answer }]]));
  });

  it("does not guess the direction, the amount or the wallet", async () => {
    rows = [row({ reason: "which_wallet", direction: null })];
    mockAccounts.mockResolvedValue([momo, airtel]);
    await render(<CheckMessage />);
    await fireEvent.press(await screen.findByText("Yes, record it"));
    expect(screen.getByText("Choose money in or money out.")).toBeTruthy();
    await fireEvent.press(screen.getByText("Money out"));
    await fireEvent.press(screen.getByText("Yes, record it"));
    expect(screen.getByText("Choose the account.")).toBeTruthy();
    expect(answers()).toEqual([]);
  });

  it("says so when the message was already answered", async () => {
    rows = [];
    await render(<CheckMessage />);
    expect(await screen.findByText("Nothing to check")).toBeTruthy();
  });
});
