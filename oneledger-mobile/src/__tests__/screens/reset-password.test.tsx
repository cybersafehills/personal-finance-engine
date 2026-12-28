import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import ResetPassword from "@/app/reset-password";
import { router, setParams } from "@/test/router-mock";

const mockSignIn = jest.fn();
const mockRelease = jest.fn();
const mockRequest = jest.fn();
const mockStart = jest.fn();
const mockFinish = jest.fn();
const mockConfirm = jest.fn();

jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("@/features/auth/SessionProvider", () => ({ useSession: () => ({ signIn: (e: string, p: string) => mockSignIn(e, p) }) }));
jest.mock("@/features/lock/LockProvider", () => ({ useLock: () => ({ releaseAfterSignIn: () => mockRelease() }) }));
jest.mock("@/features/auth/password-reset", () => ({
  requestPasswordReset: (email: string) => mockRequest(email),
  startPasswordReset: (email: string) => { mockStart(email); return { finish: mockFinish, confirm: mockConfirm }; },
}));

beforeEach(() => {
  [mockSignIn, mockRelease, mockRequest, mockStart, mockFinish, mockConfirm].forEach((m) => m.mockReset());
  mockRequest.mockResolvedValue({ ok: true });
  mockFinish.mockResolvedValue({ kind: "changed" });
  mockSignIn.mockResolvedValue({ ok: true });
  setParams({ email: "Me@Example.com" });
});
afterEach(() => jest.restoreAllMocks());

const press = (name: string) => fireEvent.press(screen.getByRole("button", { name }));
async function askForCode() {
  await render(<ResetPassword />);
  await press("Email me a code");
  await screen.findByText("Set a new password");
}
async function fillNew(code = "123456", password = "Better2pass") {
  await fireEvent.changeText(screen.getByLabelText("Verification code"), code);
  await fireEvent.changeText(screen.getByLabelText("New password"), password);
}

it("goes from the email to being signed in, without leaving the app", async () => {
  await askForCode();
  expect(mockRequest).toHaveBeenCalledWith("me@example.com");
  expect(screen.getByText("If me@example.com has a OneLedger account, we've sent it a code.")).toBeTruthy();
  await fillNew();
  await press("Save new password");
  await waitFor(() => expect(mockRelease).toHaveBeenCalled());
  expect(mockFinish).toHaveBeenCalledWith("123456", "Better2pass");
  expect(mockSignIn).toHaveBeenCalledWith("me@example.com", "Better2pass");
});

it("asks for a proper email before sending anything", async () => {
  setParams({ email: "nope" });
  await render(<ResetPassword />);
  await press("Email me a code");
  expect(await screen.findByText("Enter a valid email address.")).toBeTruthy();
  expect(mockRequest).not.toHaveBeenCalled();
});

it("stays on the email when the code couldn't be sent", async () => {
  mockRequest.mockResolvedValue({ ok: false, message: "Couldn't send the code." });
  await render(<ResetPassword />);
  await press("Email me a code");
  expect(await screen.findByText("Couldn't send the code.")).toBeTruthy();
  expect(screen.queryByLabelText("New password")).toBeNull();
});

it("checks the password before using up the code", async () => {
  await askForCode();
  await fillNew("123456", "short1");
  await press("Save new password");
  expect(await screen.findByText("Use at least 8 characters for your password.")).toBeTruthy();
  expect(mockFinish).not.toHaveBeenCalled();
});

it("shows a wrong code by the code, and signs nobody in", async () => {
  mockFinish.mockResolvedValue({ kind: "problem", field: "code", message: "That code is wrong." });
  await askForCode();
  await fillNew();
  await press("Save new password");
  expect(await screen.findByText("That code is wrong.")).toBeTruthy();
  expect(mockSignIn).not.toHaveBeenCalled();
});

it("takes the authenticator code when the account has one", async () => {
  mockFinish.mockResolvedValue({ kind: "authenticator" });
  mockConfirm.mockResolvedValue({ kind: "changed" });
  await askForCode();
  await fillNew();
  await press("Save new password");
  await screen.findByText("Confirm it's you");
  await fireEvent.changeText(screen.getByLabelText("Code"), "654321");
  await press("Save new password");
  await waitFor(() => expect(mockRelease).toHaveBeenCalled());
  expect(mockConfirm).toHaveBeenCalledWith("654321", "Better2pass");
});

it("says the password did change when signing in is refused", async () => {
  mockSignIn.mockResolvedValue({ ok: false, code: "locked_out", message: "Too many attempts." });
  await askForCode();
  await fillNew();
  await press("Save new password");
  expect(await screen.findByText("Your password is changed")).toBeTruthy();
  expect(screen.getByText("Try again in a few minutes.")).toBeTruthy();
  expect(mockRelease).not.toHaveBeenCalled();
  await press("Sign in");
  expect(router.dismissTo).toHaveBeenCalledWith("/sign-in");
});

it("waits a minute before another code, and keeps the same reset", async () => {
  await askForCode();
  expect(screen.queryByRole("button", { name: "Send a new code" })).toBeNull();
  // Back and forward again within the minute sends nothing new.
  await press("Use a different email");
  await press("Email me a code");
  expect(mockRequest).toHaveBeenCalledTimes(1);
  const later = Date.now() + 61_000;
  jest.spyOn(Date, "now").mockImplementation(() => later);
  await screen.findByRole("button", { name: "Send a new code" }, { timeout: 3_000 });
  await press("Send a new code");
  expect(await screen.findByText("A new code is on its way.")).toBeTruthy();
  expect(mockRequest).toHaveBeenCalledTimes(2);
  expect(mockStart).toHaveBeenCalledTimes(1);
});

it("submits what the boxes hold when Return is pressed", async () => {
  await render(<ResetPassword />);
  await fireEvent(screen.getByLabelText("Email"), "submitEditing", { nativeEvent: { text: "late@example.com" } });
  await screen.findByText("Set a new password");
  expect(mockRequest).toHaveBeenCalledWith("late@example.com");
  await fireEvent.changeText(screen.getByLabelText("Verification code"), "123456");
  await fireEvent(screen.getByLabelText("New password"), "submitEditing", { nativeEvent: { text: "Better2pass" } });
  await waitFor(() => expect(mockSignIn).toHaveBeenCalledWith("late@example.com", "Better2pass"));
});

it("never swallows Return: from the code box, or with half a code, it says or does something", async () => {
  await askForCode();
  await fillNew("123");
  await fireEvent(screen.getByLabelText("New password"), "submitEditing", { nativeEvent: { text: "Better2pass" } });
  expect(await screen.findByText("Enter the whole code from the email.")).toBeTruthy();
  expect(mockFinish).not.toHaveBeenCalled();
  await fillNew();
  await fireEvent(screen.getByLabelText("Verification code"), "submitEditing", { nativeEvent: { text: "123456" } });
  await waitFor(() => expect(mockFinish).toHaveBeenCalledWith("123456", "Better2pass"));
});
