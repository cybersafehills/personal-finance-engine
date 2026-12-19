import { render, screen } from "@testing-library/react-native";

import { PayingBalanceLine } from "../PayingBalanceLine";

let mockEffective = "express";
const mockWallets = jest.fn();
jest.mock("@/features/app-experience/ExperienceLaunch", () => ({ useAppExperience: () => ({ effective: mockEffective }) }));
let mockPrivacy = { amountsHidden: false, fullPrivacy: false };
jest.mock("@/features/privacy/PrivacyProvider", () => ({ usePrivacy: () => mockPrivacy }));
jest.mock("@/api/mobile-api", () => ({ fetchWallets: () => mockWallets() }));
jest.mock("@/hooks/useQuery", () => ({ useQuery: () => ({ data: mockWallets() }) }));

const result = {
  ok: true,
  workspaceId: "w1",
  wallets: [
    { id: "a1", name: "MTN MoMo", provider: "mtn_momo", currency: "RWF", isPrimary: true, latestTxnAt: null, balance: { status: "estimated", amountMinor: 5000n, asOf: null, basis: "manual", reasons: [] } },
  ],
};

beforeEach(() => {
  mockEffective = "express";
  mockPrivacy = { amountsHidden: false, fullPrivacy: false };
  mockWallets.mockReturnValue(result);
});

it("Express shows the paying account's balance", async () => {
  await render(<PayingBalanceLine accountId="a1" />);
  expect(screen.getByLabelText("Estimated balance of MTN MoMo: about RWF 5,000")).toBeTruthy();
});

it("Classic shows nothing", async () => {
  mockEffective = "classic";
  await render(<PayingBalanceLine accountId="a1" />);
  expect(screen.queryByText(/balance/i)).toBeNull();
  expect(screen.queryByTestId("paying-balance-space", { includeHiddenElements: true })).toBeNull();
});

it("shows nothing when the account isn't in the wallet list or the list failed", async () => {
  await render(<PayingBalanceLine accountId="other" />);
  expect(screen.queryByText(/balance/i)).toBeNull();
  mockWallets.mockReturnValue({ ok: false });
  await render(<PayingBalanceLine accountId="a1" />);
  expect(screen.queryByText(/balance/i)).toBeNull();
});

it.each([
  ["Hide balances", { amountsHidden: true, fullPrivacy: false }],
  ["Full privacy", { amountsHidden: false, fullPrivacy: true }],
])("%s keeps the amount off the screen and away from VoiceOver", async (_name, privacy) => {
  mockPrivacy = privacy;
  await render(<PayingBalanceLine accountId="a1" />);
  expect(screen.getByLabelText("Balance hidden")).toBeTruthy();
  expect(JSON.stringify(screen.toJSON())).not.toMatch(/5,000|MTN MoMo/);
});

it("keeps the line's height while there is nothing to show, so Send to doesn't move", async () => {
  mockWallets.mockReturnValue(undefined);
  await render(<PayingBalanceLine accountId={null} />);
  expect(screen.getByTestId("paying-balance-space", { includeHiddenElements: true })).toBeTruthy();
});

it("works out the balance left after the amount as it is typed", async () => {
  const { rerender } = await render(<PayingBalanceLine accountId="a1" amount={null} />);
  expect(screen.queryByTestId("balance-after")).toBeNull();
  await rerender(<PayingBalanceLine accountId="a1" amount={1200} />);
  expect(screen.getByTestId("balance-after")).toHaveTextContent(/Left after sending: about RWF\s?3,800 · before fees/);
  await rerender(<PayingBalanceLine accountId="a1" amount={6000} />);
  expect(screen.getByTestId("balance-after")).toHaveTextContent(/about RWF\s?1,000 more than your balance/);
});

it("never works out a balance-after when balances are hidden", async () => {
  mockPrivacy = { amountsHidden: true, fullPrivacy: false };
  await render(<PayingBalanceLine accountId="a1" amount={1200} />);
  expect(screen.queryByTestId("balance-after")).toBeNull();
});
