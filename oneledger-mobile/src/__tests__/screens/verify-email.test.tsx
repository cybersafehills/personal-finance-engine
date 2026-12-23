import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import VerifyEmail from "@/app/verify-email";
import { router } from "@/test/router-mock";

const mockVerify = jest.fn();
const mockResend = jest.fn();
const mockRelease = jest.fn();
let mockPending: { email: string; at: number } | null = null;
let mockParams: { email?: string } = { email: "me@example.com" };

// The earlier screens, which a build gets only with the journey turned off.
jest.mock("@/features/journey/enabled", () => ({ journeyFlow: () => false }));
jest.mock("expo-router", () => ({ ...jest.requireActual("@/test/router-mock"), useLocalSearchParams: () => mockParams }));
jest.mock("@/features/auth/SessionProvider", () => ({
  useSession: () => ({ verifySignupCode: (e: string, c: string) => mockVerify(e, c), resendSignupCode: (e: string) => mockResend(e) }),
}));
jest.mock("@/features/lock/LockProvider", () => ({ useLock: () => ({ releaseAfterSignIn: () => mockRelease() }) }));
jest.mock("@/features/auth/pending-signup", () => ({ loadPendingSignupDetails: async () => mockPending, savePendingSignup: async () => {} }));

beforeEach(() => { [mockVerify, mockResend, mockRelease].forEach((m) => m.mockReset()); mockParams = { email: "me@example.com" }; mockPending = null; });

describe("Verify email screen", () => {
  it("recovers from thrown verification failures without leaving the button busy", async () => {
    mockVerify.mockRejectedValueOnce(new Error("network failed")).mockResolvedValue({ ok: true });
    await render(<VerifyEmail />);
    await fireEvent.changeText(screen.getByLabelText("Verification code"), "123456");
    await fireEvent.press(screen.getByRole("button", { name: "Verify and continue" }));
    expect(await screen.findByText("Couldn't verify this code. Check your connection and try again.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Verify and continue" }));
    await waitFor(() => expect(mockRelease).toHaveBeenCalledTimes(1));
  });
  it("uses elapsed clock time for resend cooldowns and permits a retry after a failed resend", async () => {
    jest.useFakeTimers();
    try {
      mockResend.mockRejectedValueOnce(new Error("network failed")).mockResolvedValue({ ok: true });
      await render(<VerifyEmail />);
      await act(async () => { await jest.advanceTimersByTimeAsync(60_000); });
      await fireEvent.press(screen.getByRole("button", { name: "Send a new code" }));
      expect(screen.getByText("Couldn't request a new code. Check your connection and try again.")).toBeTruthy();
      await fireEvent.press(screen.getByRole("button", { name: "Send a new code" }));
      expect(mockResend).toHaveBeenCalledTimes(2);
      expect(screen.getByRole("button", { name: /Send a new code in 60s/ }).props.accessibilityState.disabled).toBe(true);
    } finally { jest.useRealTimers(); }
  });
  it("says where the code was sent, without promising a length", async () => {
    await render(<VerifyEmail />);
    expect(screen.getByText("Check me@example.com for a code. No email? You may already have an account, so try signing in.")).toBeTruthy();
  });

  it("keeps Verify off until all 6 digits are in, then verifies and lifts the lock", async () => {
    mockVerify.mockResolvedValue({ ok: true });
    await render(<VerifyEmail />);
    const verify = screen.getByRole("button", { name: "Verify and continue" });
    await fireEvent.changeText(screen.getByLabelText("Verification code"), "1234");
    expect(verify.props.accessibilityState?.disabled).toBe(true);
    await fireEvent.changeText(screen.getByLabelText("Verification code"), "123 456");
    await fireEvent.press(screen.getByRole("button", { name: "Verify and continue" }));
    await waitFor(() => expect(mockVerify).toHaveBeenCalledWith("me@example.com", "123456"));
    await waitFor(() => expect(mockRelease).toHaveBeenCalledTimes(1));
  });

  it("never sends the first six digits of an 8-digit code by itself", async () => {
    mockVerify.mockResolvedValue({ ok: true });
    await render(<VerifyEmail />);
    const field = screen.getByLabelText("Verification code");
    for (const typed of ["123456", "1234567", "12345678"]) await fireEvent.changeText(field, typed);
    expect(mockVerify).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "Verify and continue" }));
    await waitFor(() => expect(mockVerify).toHaveBeenCalledWith("me@example.com", "12345678"));
    expect(mockVerify).toHaveBeenCalledTimes(1);
  });

  it("keeps every digit of a code pasted with a space or a dash", async () => {
    mockVerify.mockResolvedValue({ ok: true });
    await render(<VerifyEmail />);
    const field = screen.getByLabelText("Verification code");
    // The field allows the separators through; the digits are cut to length after they are removed.
    expect(field.props.maxLength).toBeGreaterThanOrEqual("1234 5678".length);
    await fireEvent.changeText(field, "1234 5678");
    await fireEvent.press(screen.getByRole("button", { name: "Verify and continue" }));
    await waitFor(() => expect(mockVerify).toHaveBeenCalledWith("me@example.com", "12345678"));
  });

  it("still lifts the lock when the new session closes the screen first", async () => {
    let accept = (_: { ok: true }) => {};
    mockVerify.mockReturnValue(new Promise((resolve) => { accept = resolve; }));
    const view = await render(<VerifyEmail />);
    await fireEvent.changeText(screen.getByLabelText("Verification code"), "123456");
    // The press settles only once the code is accepted, so it isn't awaited until then.
    const pressed = fireEvent.press(screen.getByRole("button", { name: "Verify and continue" }));
    await waitFor(() => expect(mockVerify).toHaveBeenCalled());
    void view.unmount();
    accept({ ok: true });
    await pressed;
    await waitFor(() => expect(mockRelease).toHaveBeenCalledTimes(1));
  });

  it("shows a wrong code under the box and does not continue", async () => {
    mockVerify.mockResolvedValue({ ok: false, message: "That code didn't match. Check the email and try again." });
    await render(<VerifyEmail />);
    await fireEvent.changeText(screen.getByLabelText("Verification code"), "123456");
    await fireEvent.press(screen.getByRole("button", { name: "Verify and continue" }));
    expect(await screen.findByText(/didn't match/)).toBeTruthy();
    expect(mockRelease).not.toHaveBeenCalled();
  });

  it("makes the person wait a minute before a new code", async () => {
    await render(<VerifyEmail />);
    const resend = screen.getByRole("button", { name: /Send a new code in \d+s/ });
    expect(resend.props.accessibilityState?.disabled).toBe(true);
    expect(mockResend).not.toHaveBeenCalled();
  });

  it("offers the way out for someone who used the link", async () => {
    await render(<VerifyEmail />);
    router.dismissTo.mockReset();
    await fireEvent.press(screen.getByRole("button", { name: "I used the link: sign in" }));
    expect(router.dismissTo).toHaveBeenCalledWith("/sign-in");
  });
});


it("does not restart an elapsed resend cooldown when verification is reopened with an email", async () => {
  mockPending = { email: "me@example.com", at: Date.now() - 90_000 };
  await render(<VerifyEmail />);
  await waitFor(() => expect(screen.getByRole("button", { name: "Send a new code" }).props.accessibilityState.disabled).toBe(false));
});

it("does not use another email's saved cooldown for the current verification", async () => {
  mockPending = { email: "other@example.com", at: Date.now() - 90_000 };
  await render(<VerifyEmail />);
  await waitFor(() => expect(screen.getByRole("button", { name: /Send a new code in/ }).props.accessibilityState.disabled).toBe(true));
  expect(screen.getByText("Check me@example.com for a code. No email? You may already have an account, so try signing in.")).toBeTruthy();
});
