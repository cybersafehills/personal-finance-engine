import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Linking } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import SignUp from "@/app/sign-up";
import { JourneySignUp } from "@/features/journey/JourneySignUp";
import { setLocale } from "@/i18n";
import fr from "@/i18n/messages/fr";
import { router } from "@/test/router-mock";

const mockSignUp = jest.fn();
const mockRelease = jest.fn();
jest.mock("@/features/lock/LockProvider", () => ({ useLock: () => ({ releaseAfterSignIn: () => mockRelease() }) }));
jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("@/features/auth/SessionProvider", () => ({ useSession: () => ({ signUp: (e: string, p: string) => mockSignUp(e, p) }) }));
jest.mock("@/lib/config", () => ({ config: { apiBaseUrl: "https://app.example.test" }, isConfigured: true }));

beforeEach(() => { mockSignUp.mockReset(); mockRelease.mockReset(); router.push.mockReset(); });

const fill = async (email: string, password: string) => {
  await fireEvent.changeText(screen.getByLabelText("Email"), email);
  await fireEvent.changeText(screen.getByLabelText("Password"), password);
  await fireEvent.changeText(screen.getByLabelText("Confirm password"), password);
};

describe("Create account screen", () => {
  it.each([["en", "Terms of Use"], ["fr", fr.common.termsOfUse]] as const)("opens the Terms of Use in the app (%s)", async (locale, label) => {
    const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
    setLocale(locale);
    await render(<SignUp />);
    await fireEvent.press(screen.getByText(label));
    expect(router.push).toHaveBeenCalledWith("/terms-of-use");
    expect(openURL).not.toHaveBeenCalled();
    openURL.mockRestore();
  });
  it("reports a thrown failure and lets the person retry instead of remaining busy", async () => {
    mockSignUp.mockRejectedValueOnce(new Error("network unavailable")).mockResolvedValue({ ok: true, needsCode: true });
    await render(<SignUp />);
    await fill("me@example.com", "abcd1234");
    await fireEvent.press(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByText(/Check your email before trying again/)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Create account" }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith({ pathname: "/verify-email", params: { email: "me@example.com" } }));
  });
  it("creates the account and goes to the code screen", async () => {
    mockSignUp.mockResolvedValue({ ok: true, needsCode: true });
    await render(<SignUp />);
    await fill(" Me@Example.com ", "abcd1234");
    await fireEvent.press(screen.getByRole("button", { name: "Create account" }));
    await waitFor(() => expect(mockSignUp).toHaveBeenCalledWith("me@example.com", "abcd1234"));
    expect(router.push).toHaveBeenCalledWith({ pathname: "/verify-email", params: { email: "me@example.com" } });
  });

  it("releases the app lock when the account is ready at once (no email code needed)", async () => {
    mockSignUp.mockResolvedValue({ ok: true, needsCode: false });
    await render(<SignUp />);
    await fill("me@example.com", "abcd1234");
    await fireEvent.press(screen.getByRole("button", { name: "Create account" }));
    await waitFor(() => expect(mockRelease).toHaveBeenCalledTimes(1));
    expect(router.push).not.toHaveBeenCalled();
  });

  it("shows what is wrong with the email and password and sends nothing", async () => {
    await render(<SignUp />);
    await fill("nope", "short");
    await fireEvent.press(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByText("Enter a valid email address.")).toBeTruthy();
    expect(screen.getByText(/at least 8 characters/i)).toBeTruthy();
    expect(mockSignUp).not.toHaveBeenCalled();
  });

  it("keeps Create account off until the password is typed the same twice", async () => {
    await render(<SignUp />);
    expect(screen.getByRole("button", { name: "Create account" }).props.accessibilityState.disabled).toBe(true);
    await fireEvent.changeText(screen.getByLabelText("Email"), "me@example.com");
    await fireEvent.changeText(screen.getByLabelText("Password"), "abcd1234");
    await fireEvent.changeText(screen.getByLabelText("Confirm password"), "abcd1235");
    expect(screen.getByText("Passwords don't match.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Create account" }).props.accessibilityState.disabled).toBe(true);
    await fireEvent(screen.getByLabelText("Confirm password"), "submitEditing", { nativeEvent: { text: "abcd1235" } });
    expect(mockSignUp).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "Show confirm password" }));
    expect(screen.getByLabelText("Confirm password").props.secureTextEntry).toBe(false);
  });

  it.each([["plain", SignUp], ["journey", JourneySignUp]] as const)("creates the account when Return arrives before the app has caught up (%s)", async (_look, Screen) => {
    mockSignUp.mockResolvedValue({ ok: true, needsCode: true });
    await render(<SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}><Screen /></SafeAreaProvider>);
    await fill("me@example.com", "abcd1234");
    await fireEvent.changeText(screen.getByLabelText("Confirm password"), "abcd");
    await fireEvent(screen.getByLabelText("Confirm password"), "submitEditing", { nativeEvent: { text: "abcd1234" } });
    await waitFor(() => expect(mockSignUp).toHaveBeenCalledWith("me@example.com", "abcd1234"));
  });

  it("shows the server's refusal and stays here", async () => {
    mockSignUp.mockResolvedValue({ ok: false, message: "That address already has an account. Sign in instead." });
    await render(<SignUp />);
    await fill("me@example.com", "abcd1234");
    await fireEvent.press(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByText("That address already has an account. Sign in instead.")).toBeTruthy();
    expect(router.push).not.toHaveBeenCalled();
  });
});


it("returns to sign-in even when growth questions precede registration", async () => {
  router.dismissTo.mockReset();
  await render(<SignUp />);
  await fireEvent.press(screen.getByRole("button", { name: "Already have an account? Sign in" }));
  expect(router.dismissTo).toHaveBeenCalledWith("/sign-in");
});

it("is in French when French is chosen", async () => {
  setLocale("fr", { persist: false });
  await render(<SignUp />);
  expect(screen.getByText(fr.plainSignUp.sub)).toBeTruthy();
  expect(screen.getByLabelText(fr.common.confirmPassword)).toBeTruthy();
  expect(screen.getByRole("button", { name: fr.plainSignUp.submit })).toBeTruthy();
});
