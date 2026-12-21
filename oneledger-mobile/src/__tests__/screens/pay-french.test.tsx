import { render, screen, waitFor } from "@testing-library/react-native";

import PayNew from "@/app/(app)/pay-new";
import Requests from "@/app/(app)/requests";
import { LAUNCHER_ACTIONS } from "@/features/pay/launcher";
import { setLocale } from "@/i18n/store";
import { resetRouterMock, setParams } from "@/test/router-mock";

jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("@/lib/device-store", () => ({ deviceStore: { get: async () => null, set: async () => undefined, remove: async () => undefined } }));
jest.mock("@/api/mobile-api", () => ({}));
jest.mock("@/features/pay/recipients", () => ({ ...jest.requireActual("@/features/pay/recipients"), getTrustedRecipients: async () => [] }));
jest.mock("@/features/pay/quick-contacts", () => ({ loadQuickContacts: async () => [] }));
jest.mock("@/features/pay/payment-accounts", () => ({ loadPayableAccounts: async () => [{ id: "acc1", name: "MTN MoMo" }] }));
jest.mock("@/features/requests/actions", () => ({ listRequests: async () => ({ ok: true, requests: [] }) }));

beforeEach(() => {
  resetRouterMock();
  setLocale("fr", { persist: false });
});
afterEach(() => setLocale("en", { persist: false }));

it("shows the Pay screen in French", async () => {
  setParams({ type: "pay_person" });
  await render(<PayNew />);
  await waitFor(() => expect(screen.getByRole("button", { name: "Envoyer" })).toBeEnabled());
  expect(screen.getByText("Envoyer à")).toBeTruthy();
  expect(screen.getByText("Saisir le montant")).toBeTruthy();
  expect(screen.getByLabelText("Destinataire")).toBeTruthy();
});

it("shows payment requests in French", async () => {
  await render(<Requests />);
  expect(await screen.findByText("Aucune demande de paiement")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Nouvelle demande" })).toBeTruthy();
});

it("words shared lists in the language chosen when they are read", () => {
  expect(LAUNCHER_ACTIONS[0].label).toBe("Payer une personne");
  setLocale("en", { persist: false });
  expect(LAUNCHER_ACTIONS[0].label).toBe("Pay a person");
});
