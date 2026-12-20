import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { resetLocaleForTests, setLocale } from "@/i18n";
import PhoneNumbers from "@/app/(app)/phone-numbers";

const mockPhones = jest.fn();
const mockSend = jest.fn();
const mockCheck = jest.fn();

jest.mock("@/features/auth/SessionProvider", () => ({ useSession: () => ({ signOut: jest.fn() }), useSessionUserId: () => "user" }));
jest.mock("expo-crypto", () => ({ randomUUID: () => "00000000-0000-4000-8000-000000000099" }));
jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("@/features/phone/api", () => ({ fetchPhones: () => mockPhones() }));
jest.mock("@/features/onboarding/phone-verification", () => ({
  sendPhoneCode: (...args: unknown[]) => mockSend(...args),
  checkPhoneCode: (...a: unknown[]) => mockCheck(...a),
  makePhonePrimary: jest.fn(),
  removePhone: jest.fn(),
}));

const one = { id: "p1", msisdn: "250788000111", display: "078 800 0111", isPrimary: true };

afterEach(() => resetLocaleForTests());

beforeEach(() => {
  mockPhones.mockReset().mockResolvedValue({ kind: "ok", enabled: true, phones: [one] });
  mockSend.mockReset().mockResolvedValue({ kind: "ok", body: { challengeId: "c1" } });
  mockCheck.mockReset().mockResolvedValue({ kind: "ok", body: { phoneId: "p2" } });
});

describe("Mobile numbers screen", () => {
  it("lists the primary number and verifies another with a code", async () => {
    await render(<PhoneNumbers />);
    expect(await screen.findByText("078 800 0111")).toBeTruthy();
    expect(screen.getByText("Primary")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Mobile number"), "0789 123 456");
    await fireEvent.press(screen.getByRole("button", { name: "Send code" }));
    await waitFor(() => expect(mockSend).toHaveBeenCalledWith("250789123456", expect.any(String), false));
    await fireEvent.changeText(await screen.findByLabelText("Code"), "123456");
    await fireEvent.press(screen.getByRole("button", { name: "Verify" }));
    await waitFor(() => expect(mockCheck).toHaveBeenCalledWith("c1", "123456"));
    expect(await screen.findByText("Number verified.")).toBeTruthy();
  });

  it("offers no form while verification is off", async () => {
    mockPhones.mockResolvedValue({ kind: "ok", enabled: false, phones: [] });
    await render(<PhoneNumbers />);
    expect(await screen.findByText("Number verification isn't available yet.")).toBeTruthy();
    expect(screen.queryByLabelText("Mobile number")).toBeNull();
  });
});


it("shows pending delivery and disables resend during the server cooldown", async () => {
  mockSend.mockResolvedValue({ kind: "ok", body: { challengeId: "c1", pending: true, retryAfter: 60 } });
  await render(<PhoneNumbers />);
  await fireEvent.changeText(await screen.findByLabelText("Mobile number"), "0789 123 456");
  await fireEvent.press(screen.getByRole("button", { name: "Send code" }));
  expect(await screen.findByText("The message may still be on its way.")).toBeTruthy();
  expect(screen.getByRole("button", { name: /Send again in/ })).toBeDisabled();
  expect(mockSend).toHaveBeenCalledTimes(1);
});

it("reuses the operation key after a lost response", async () => {
  mockSend.mockResolvedValueOnce({ kind: "error", message: "Offline" });
  await render(<PhoneNumbers />);
  await fireEvent.changeText(await screen.findByLabelText("Mobile number"), "0789 123 456");
  await fireEvent.press(screen.getByRole("button", { name: "Send code" }));
  expect(await screen.findByText("Offline")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Send code" }));
  await waitFor(() => expect(mockSend).toHaveBeenCalledTimes(2));
  expect(mockSend.mock.calls[0]?.[1]).toBe(mockSend.mock.calls[1]?.[1]);
});

it("gives a return path when recent authentication is required", async () => {
  mockSend.mockResolvedValue({ kind: "error", status: "reauth", message: "Sign in again." });
  await render(<PhoneNumbers />);
  await fireEvent.changeText(await screen.findByLabelText("Mobile number"), "0789 123 456");
  await fireEvent.press(screen.getByRole("button", { name: "Send code" }));
  expect(await screen.findByRole("button", { name: "Sign out to sign in again" })).toBeTruthy();
});


it("renders verification entry and the code prompt in French", async () => {
  setLocale("fr", { persist: false });
  await render(<PhoneNumbers />);
  expect(await screen.findByText("Numéros de mobile")).toBeTruthy();
  await fireEvent.changeText(await screen.findByLabelText("Numéro de mobile"), "0789 123 456");
  await fireEvent.press(screen.getByRole("button", { name: "Envoyer le code" }));
  expect(await screen.findByLabelText("Code")).toBeTruthy();
  expect(await screen.findByRole("button", { name: "Vérifier" })).toBeTruthy();
});
