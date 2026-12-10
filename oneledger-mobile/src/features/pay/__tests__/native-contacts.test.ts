import { Platform } from "react-native";
import { pickPhoneContact, savePhoneContact } from "../phone-contacts";

const mockPick = jest.fn();
const mockForm = jest.fn();
const mockPermission = jest.fn();
const originalOS = Platform.OS;
jest.mock("expo-contacts/legacy", () => ({
  presentContactPickerAsync: () => mockPick(),
  presentFormAsync: (...args: unknown[]) => mockForm(...args),
  requestPermissionsAsync: () => mockPermission(),
  ContactTypes: { Person: "person" },
}));

beforeEach(() => { mockPick.mockReset(); mockForm.mockReset(); mockPermission.mockReset().mockResolvedValue({ granted: true }); });
afterEach(() => { Platform.OS = originalOS; });

it("uses the compatible native picker and maps the selected snapshot", async () => {
  mockPick.mockResolvedValue({ firstName: "Mum", phoneNumbers: [{ number: "+250 725 885 223" }] });
  expect(await pickPhoneContact()).toEqual({ ok: true, contact: { name: "Mum", number: "0725885223" } });
});
it("dismisses the native picker without showing a validation error", async () => {
  mockPick.mockResolvedValue(null);
  expect(await pickPhoneContact()).toMatchObject({ ok: false, cancelled: true });
});
it("opens the actual phone contact form, rather than toggling a future app save", async () => {
  mockForm.mockResolvedValue(null);
  expect(await savePhoneContact("Mum", "0725 88 52 23")).toMatchObject({ ok: true });
  expect(mockForm).toHaveBeenCalledWith(undefined, expect.objectContaining({
    firstName: "Mum", phoneNumbers: [{ label: "mobile", number: "0725885223" }],
  }), { isNew: true });
});
it("does not open a contact form for an empty number", async () => {
  expect(await savePhoneContact("Mum", "")).toMatchObject({ ok: false });
  expect(mockForm).not.toHaveBeenCalled();
});

it("requests Android read permission before fetching the selected contact", async () => {
  Platform.OS = "android";
  mockPick.mockResolvedValue({ name: "Mum", phoneNumbers: [{ number: "0725885223" }] });
  expect(await pickPhoneContact()).toMatchObject({ ok: true });
  expect(mockPermission).toHaveBeenCalledTimes(1);
  expect(mockPermission.mock.invocationCallOrder[0]).toBeLessThan(mockPick.mock.invocationCallOrder[0]);
});
it("does not open the Android picker when permission is denied", async () => {
  Platform.OS = "android";
  mockPermission.mockResolvedValue({ granted: false });
  expect(await pickPhoneContact()).toMatchObject({ ok: false, cancelled: false, message: expect.stringContaining("Allow Contacts access") });
  expect(mockPick).not.toHaveBeenCalled();
});
