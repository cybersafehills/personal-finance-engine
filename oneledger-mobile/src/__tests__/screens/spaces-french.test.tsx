import { render, screen } from "@testing-library/react-native";

import SpaceMembers from "@/app/(app)/space-members";
import Wallets from "@/app/(app)/wallets";
import { KIND_TITLES } from "@/features/my-banks/providers";
import { KIND_LABEL } from "@/features/people/display";
import { PrivacyProvider } from "@/features/privacy/PrivacyProvider";
import { ROLE_OPTIONS } from "@/features/spaces/members";
import { kindLabel, type Space } from "@/features/spaces/spaces";
import { PROVIDER_LABEL, STATUS_LABEL } from "@/features/wallets/display";
import { messagesFor } from "@/i18n/messages";
import { setLocale } from "@/i18n/store";
import { resetRouterMock } from "@/test/router-mock";

const mockWallets = jest.fn();
const house: Space = { id: "w1", name: "Foyer Dolton", kind: "household", role: "owner" };

jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("@/lib/device-store", () => ({ deviceStore: { get: async () => null, set: async () => undefined, remove: async () => undefined } }));
jest.mock("@/features/auth/SessionProvider", () => ({ useSessionUserId: () => "u-me", useSession: () => ({ session: { user: { id: "u-me" } } }) }));
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({
  useActiveSpace: () => ({ spaces: [], active: house, activeId: "w1", setActive: () => {}, activateCreated: async () => {} }),
}));
jest.mock("@/features/spaces/members-queries", () => ({
  getMembers: async () => [{ membershipId: "m1", userId: "u-me", role: "owner", status: "active", joinedAt: null, isSelf: true }],
  getMemberNames: async () => new Map(),
  getPendingInvites: async () => [],
}));
jest.mock("@/api/mobile-api", () => ({ fetchWallets: () => mockWallets() }));

const wallet = { id: "a", name: "Mon MoMo", provider: "mtn_momo", currency: "RWF", isPrimary: true, latestTxnAt: null, balance: { status: "confirmed", amountMinor: 14416n, asOf: null, basis: "provider_reported", reasons: [] } };

beforeEach(() => {
  resetRouterMock();
  setLocale("fr", { persist: false });
  mockWallets.mockReset().mockResolvedValue({ ok: true, workspaceId: "w1", wallets: [wallet] });
});
afterEach(() => setLocale("en", { persist: false }));

it("shows a household's members in French", async () => {
  await render(<SpaceMembers />);
  expect(await screen.findByText("Vous")).toBeTruthy();
  expect(screen.getByText("Foyer · membres et invitations")).toBeTruthy();
  expect(screen.getByText("Comment fonctionnent les foyers")).toBeTruthy();
  expect(screen.getByText("Inviter quelqu’un")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Envoyer l’invitation" })).toBeTruthy();
});

it("shows wallets in French, with French amounts", async () => {
  await render(<PrivacyProvider><Wallets /></PrivacyProvider>);
  expect(await screen.findByText("14\u202f416\u00a0RWF")).toBeTruthy();
  expect(screen.getByText("Signalé par message")).toBeTruthy();
  expect(screen.getByText("MTN MoMo · Portefeuille principal")).toBeTruthy();
});

it("words a failed wallet load in French", async () => {
  mockWallets.mockResolvedValue({ ok: false, reason: "error", message: "Couldn't load your wallets. Check your connection and try again." });
  await render(<PrivacyProvider><Wallets /></PrivacyProvider>);
  expect(await screen.findByText("Impossible de charger vos portefeuilles. Vérifiez votre connexion et réessayez.")).toBeTruthy();
});

it("words shared tables in the language chosen when they are read", () => {
  expect(kindLabel("household")).toBe("Foyer");
  expect(STATUS_LABEL.estimated).toBe("Estimé");
  expect(PROVIDER_LABEL.cash).toBe("Espèces");
  expect(PROVIDER_LABEL.unknown_provider).toBeUndefined();
  expect(KIND_LABEL.merchant).toBe("Marchand");
  expect(KIND_TITLES.mfi).toBe("Épargne et microfinance");
  expect(ROLE_OPTIONS[0].label).toBe("Propriétaire");
  setLocale("en", { persist: false });
  expect(STATUS_LABEL.estimated).toBe("Estimated");
  expect(ROLE_OPTIONS[0].label).toBe("Owner");
});

it("leaves English failures untouched", () => {
  const english = "Couldn't load your wallets. Check your connection and try again.";
  expect(messagesFor("en").spaces.bearer(english)).toBe(english);
  expect(messagesFor("fr").spaces.bearer("Something the server said.")).toBe("Something the server said.");
});
