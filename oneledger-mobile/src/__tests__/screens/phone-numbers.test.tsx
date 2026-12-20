import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import PhoneNumbers from "@/app/(app)/phone-numbers";

const mockPhones = jest.fn();
const mockSend = jest.fn();
const mockCheck = jest.fn();

jest.mock("@/features/auth/SessionProvider", () => ({ useSession: () => ({ signOut: jest.fn() }), useSessionUserId: () => "user" }));
jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("@/features/phone/api", () => ({ fetchPhones: () => mockPhones() }));
jest.mock("@/features/onboarding/phone-verification", () => ({
  sendPhoneCode: (n: string) => mockSend(n),
  checkPhoneCode: (...a: unknown[]) => mockCheck(...a),
  makePhonePrimary: jest.fn(),
  removePhone: jest.fn(),
}));

const one = { id: "p1", msisdn: "250788000111", display: "078 800 0111", isPrimary: true };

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
    await waitFor(() => expect(mockSend).toHaveBeenCalledWith("250789123456"));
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
