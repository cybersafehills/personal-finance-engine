import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Pressable, Text, View } from "react-native";

import { usePhoneStep } from "../usePhoneStep";

const mockSend = jest.fn();
const mockCheck = jest.fn();
const mockPrimary = jest.fn();
const mockReauth = jest.fn();
const mockContact = jest.fn(async (..._a: unknown[]) => ({ ok: true as const }));
jest.mock("@/features/onboarding/phone-verification", () => ({
  sendPhoneCode: (x: unknown) => mockSend(x),
  checkPhoneCode: (a: unknown, b: unknown) => mockCheck(a, b),
  makePhonePrimary: (x: unknown) => mockPrimary(x),
}));
jest.mock("@/features/onboarding/service", () => ({ saveContactPhone: (x: unknown) => mockContact(x) }));

const done = jest.fn();

function Harness() {
  const s = usePhoneStep({
    country: "RW",
    copy: { title: "Number", sub: "Sub", cta: "Continue", skip: "Skip" },
    busy: false,
    run: async (work, then) => { if ((await work()).ok) then(); },
    onSaved: () => {},
    onDone: done,
    onReauth: mockReauth,
  });
  return (
    <View>
      <Text>{s.title}</Text>
      {s.children}
      {[s.primary, s.secondary].map((b) => b && <Pressable key={b.label} accessibilityRole="button" onPress={b.onPress}><Text>{b.label}</Text></Pressable>)}
    </View>
  );
}

beforeEach(() => {
  [mockSend, mockCheck, mockPrimary, mockContact, done].forEach((m) => m.mockClear());
  mockCheck.mockReset();
  mockPrimary.mockReset().mockResolvedValue({ kind: "ok", body: {} });
  mockReauth.mockClear();
  mockSend.mockReset().mockResolvedValue({ kind: "ok", body: { challengeId: "c1" } });
});

const press = async (name: string) => fireEvent.press(await screen.findByRole("button", { name }));
const enter = async (label: string, value: string, button: string) => {
  await fireEvent.changeText(await screen.findByLabelText(label), value);
  await press(button);
};

test("verifies a number, then a second one and makes it primary", async () => {
  mockCheck.mockResolvedValueOnce({ kind: "ok", body: { phoneId: "p1", isPrimary: true } });
  await render(<Harness />);
  await enter("Mobile number", "0788 123 456", "Continue");
  await enter("Code", "123456", "Verify");
  await press("Add another number");

  mockCheck.mockResolvedValueOnce({ kind: "ok", body: { phoneId: "p2", isPrimary: false } });
  await enter("Mobile number", "0791 112 222", "Continue");
  await enter("Code", "654321", "Verify");
  await press("Use the new number");

  await waitFor(() => expect(done).toHaveBeenCalledTimes(1));
  expect(mockPrimary).toHaveBeenCalledWith("p2");
  // The contact number stays the first one.
  expect(mockContact.mock.calls).toEqual([["+250788123456"]]);
});

test("moves straight on where numbers are not verified", async () => {
  mockSend.mockResolvedValue({ kind: "unavailable" });
  await render(<Harness />);
  await enter("Mobile number", "0788 123 456", "Continue");
  await waitFor(() => expect(done).toHaveBeenCalled());
  expect(mockContact).toHaveBeenCalledWith("+250788123456");
});

test("a refused code is kept on screen", async () => {
  mockCheck.mockResolvedValue({ kind: "error", message: "That code isn't right." });
  await render(<Harness />);
  await enter("Mobile number", "0788 123 456", "Continue");
  await enter("Code", "000000", "Verify");
  await waitFor(() => expect(mockCheck).toHaveBeenCalled());
  expect(screen.getByText("Enter your code")).toBeTruthy();
  expect(done).not.toHaveBeenCalled();
});


test("primary choice offers reauthentication when sign-in is stale", async () => {
  mockCheck.mockResolvedValueOnce({ kind: "ok", body: { phoneId: "p2", isPrimary: false } });
  mockPrimary.mockResolvedValueOnce({ kind: "error", status: "reauth", message: "Sign in again." });
  await render(<Harness />);
  await enter("Mobile number", "0788 123 456", "Continue");
  await enter("Code", "123456", "Verify");
  await press("Use the new number");
  await press("Sign out to sign in again");
  expect(mockReauth).toHaveBeenCalledTimes(1);
  expect(done).not.toHaveBeenCalled();
});
