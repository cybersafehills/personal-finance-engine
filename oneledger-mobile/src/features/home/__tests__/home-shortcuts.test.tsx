import { fireEvent, render, screen } from "@testing-library/react-native";

import { PrivacyProvider } from "@/features/privacy/PrivacyProvider";
import type { Wallet } from "@/features/wallets/types";
import { resetRouterMock, router } from "@/test/router-mock";

import { WalletStrip } from "../WalletStrip";

jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("@/lib/device-store", () => ({ deviceStore: { get: async () => JSON.stringify({ hidden: true }), set: async () => {} } }));

beforeEach(() => resetRouterMock());

const wallet = { id: "a", name: "Real MoMo wallet", provider: "mtn_momo", currency: "RWF", isPrimary: true, latestTxnAt: null, balance: { status: "confirmed", amountMinor: 14416n, asOf: null, basis: "provider_reported", reasons: [] } } as unknown as Wallet;

describe("Home wallet cards", () => {
  it("keeps a hidden balance out of the screen and the spoken label", async () => {
    await render(<PrivacyProvider userId="u1"><WalletStrip wallets={[wallet]} /></PrivacyProvider>);
    expect(await screen.findByRole("button", { name: "Open Real MoMo wallet, amount hidden, Reported by message" })).toBeTruthy();
    expect(screen.queryByText(/14,416/)).toBeNull();
    expect(screen.queryByLabelText(/14,416/)).toBeNull();
  });

  it("opens the wallet that was tapped", async () => {
    await render(<WalletStrip wallets={[wallet]} />);
    await fireEvent.press(screen.getByRole("button", { name: /^Open Real MoMo wallet/ }));
    expect(router.push).toHaveBeenLastCalledWith({ pathname: "/wallet/[id]", params: { id: "a" } });
  });

  it("opens all wallets from the last tile", async () => {
    await render(<WalletStrip wallets={[wallet]} />);
    await fireEvent.press(screen.getByRole("button", { name: "All wallets" }));
    expect(router.push).toHaveBeenLastCalledWith("/wallets");
  });
});
