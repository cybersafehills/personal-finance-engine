import { render, screen } from "@testing-library/react-native";

import { PayingBalanceLine } from "../PayingBalanceLine";

let mockEffective = "express";
const mockWallets = jest.fn();
jest.mock("@/features/app-experience/ExperienceLaunch", () => ({ useAppExperience: () => ({ effective: mockEffective }) }));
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
});

it("shows nothing when the account isn't in the wallet list or the list failed", async () => {
  await render(<PayingBalanceLine accountId="other" />);
  expect(screen.queryByText(/balance/i)).toBeNull();
  mockWallets.mockReturnValue({ ok: false });
  await render(<PayingBalanceLine accountId="a1" />);
  expect(screen.queryByText(/balance/i)).toBeNull();
});
