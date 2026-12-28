import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import SignIn from "@/app/sign-in";
import { router } from "@/test/router-mock";

const mockSignIn = jest.fn();
const mockRelease = jest.fn();
const mockOpenUrl = jest.fn();
const mockConfig = { apiBaseUrl: "https://app.example.test", configured: true, growthOnboarding: false };

jest.mock("@/features/auth/SessionProvider", () => ({
  useSession: () => ({ signIn: (e: string, p: string) => mockSignIn(e, p) }),
}));
jest.mock("@/features/lock/LockProvider", () => ({
  useLock: () => ({ releaseAfterSignIn: () => mockRelease() }),
}));
jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("expo-linking", () => ({ openURL: (url: string) => mockOpenUrl(url) }));
jest.mock("@/lib/config", () => ({
  config: {
    get growthOnboarding() { return mockConfig.growthOnboarding; },
    get apiBaseUrl() {
      return mockConfig.apiBaseUrl;
    },
  },
  get isConfigured() {
    return mockConfig.configured;
  },
}));

beforeEach(() => {
  [mockSignIn, mockRelease, mockOpenUrl].forEach((m) => m.mockReset());
  mockConfig.apiBaseUrl = "https://app.example.test";
  mockConfig.configured = true;
  mockConfig.growthOnboarding = false;
});

async function fill(email: string, password: string) {
  await fireEvent.changeText(screen.getByLabelText("Email"), email);
  await fireEvent.changeText(screen.getByLabelText("Password"), password);
}

describe("Sign-in screen", () => {
  it("signs in with a trimmed email and lifts the lock", async () => {
    mockSignIn.mockResolvedValue({ ok: true });
    await render(<SignIn />);
    await fill("  me@example.com ", "hunter2");
    await fireEvent.press(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => expect(mockSignIn).toHaveBeenCalledWith("me@example.com", "hunter2"));
    await waitFor(() => expect(mockRelease).toHaveBeenCalledTimes(1));
  });

  it("asks for both fields and never calls the server when one is missing", async () => {
    await render(<SignIn />);
    await fill("me@example.com", "");
    await fireEvent.press(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByText("Enter your email and password.")).toBeTruthy();
    expect(mockSignIn).not.toHaveBeenCalled();
    expect(mockRelease).not.toHaveBeenCalled();
  });

  it("shows the server's reason and does not release the lock when sign-in fails", async () => {
    mockSignIn.mockResolvedValue({ ok: false, message: "Invalid email or password." });
    await render(<SignIn />);
    await fill("me@example.com", "wrong");
    await fireEvent.press(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByText("Invalid email or password.")).toBeTruthy();
    expect(mockRelease).not.toHaveBeenCalled();
  });

  it("signs in from the keyboard's Go key", async () => {
    mockSignIn.mockResolvedValue({ ok: true });
    await render(<SignIn />);
    await fill("me@example.com", "hunter2");
    await fireEvent(screen.getByLabelText("Password"), "submitEditing", { nativeEvent: { text: "hunter2" } });
    await waitFor(() => expect(mockSignIn).toHaveBeenCalledTimes(1));
  });

  it("signs in with what the box holds when Return arrives before the app has caught up", async () => {
    mockSignIn.mockResolvedValue({ ok: true });
    await render(<SignIn />);
    // On a slow phone: the first letters reached the app, the rest are only in the box.
    await fill("me@example.com", "hun");
    await fireEvent(screen.getByLabelText("Password"), "submitEditing", { nativeEvent: { text: "hunter2" } });
    await waitFor(() => expect(mockSignIn).toHaveBeenCalledWith("me@example.com", "hunter2"));
    expect(screen.queryByText("Enter your email and password.")).toBeNull();
  });

  it("still asks for the password when Return is pressed on an empty box", async () => {
    await render(<SignIn />);
    await fill("me@example.com", "");
    await fireEvent(screen.getByLabelText("Password"), "submitEditing", { nativeEvent: { text: "" } });
    expect(await screen.findByText("Enter your email and password.")).toBeTruthy();
    expect(mockSignIn).not.toHaveBeenCalled();
  });

  it("uses what the password box really holds once typing ends", async () => {
    mockSignIn.mockResolvedValue({ ok: true });
    await render(<SignIn />);
    await fill("me@example.com", "hun");
    await fireEvent(screen.getByLabelText("Password"), "endEditing", { nativeEvent: { text: "hunter2" } });
    await fireEvent.press(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(mockSignIn).toHaveBeenCalledWith("me@example.com", "hunter2"));
  });

  it("ignores a second press while signing in", async () => {
    let finish!: (v: { ok: true }) => void;
    mockSignIn.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await render(<SignIn />);
    await fill("me@example.com", "hunter2");
    const button = screen.getByRole("button", { name: "Sign in" });
    // Not awaited: the first press's handler stays pending until we finish it.
    void fireEvent.press(button);
    await waitFor(() => expect(mockSignIn).toHaveBeenCalledTimes(1));
    void fireEvent.press(button);
    void fireEvent(screen.getByLabelText("Password"), "submitEditing", { nativeEvent: { text: "hunter2" } });
    expect(mockSignIn).toHaveBeenCalledTimes(1);
    finish({ ok: true });
    await waitFor(() => expect(mockRelease).toHaveBeenCalledTimes(1));
  });

  it("masks the password while typing", async () => {
    await render(<SignIn />);
    expect(screen.getByLabelText("Password").props.secureTextEntry).toBe(true);
  });

  it("warns when the build is not connected to a backend", async () => {
    mockConfig.configured = false;
    await render(<SignIn />);
    expect(screen.getByText(/isn't connected to OneLedger yet/)).toBeTruthy();
  });

  it("opens in-app account creation", async () => {
    await render(<SignIn />);
    await fireEvent.press(screen.getByRole("button", { name: "New here? Create an account" }));
    expect(router.push).toHaveBeenCalledWith("/sign-up");
    expect(mockOpenUrl).not.toHaveBeenCalled();
  });

  it("tells someone held before opening day that their account is saved, with nothing to fix", async () => {
    mockSignIn.mockResolvedValue({ ok: false, code: "prelaunch_hold", message: "x" });
    await render(<SignIn />);
    await fill("me@example.com", "hunter2");
    await fireEvent.press(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("Your account is saved")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Enter the code from your email" })).toBeNull();
    expect(mockRelease).not.toHaveBeenCalled();
  });

  it("offers the code screen when the address is not confirmed yet", async () => {
    mockSignIn.mockResolvedValue({ ok: false, code: "invalid_credentials", message: "Email not confirmed" });
    await render(<SignIn />);
    await fill("Me@Example.com", "hunter2");
    await fireEvent.press(screen.getByRole("button", { name: "Sign in" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Enter the code from your email" }));
    expect(router.push).toHaveBeenCalledWith({ pathname: "/verify-email", params: { email: "me@example.com" } });
  });

  it("resets a forgotten password inside the app, with the email already typed", async () => {
    await render(<SignIn />);
    await fireEvent.changeText(screen.getByLabelText("Email"), " me@example.com ");
    await fireEvent.press(screen.getByRole("button", { name: "Forgot password?" }));
    expect(router.push).toHaveBeenCalledWith({ pathname: "/reset-password", params: { email: "me@example.com" } });
    expect(mockOpenUrl).not.toHaveBeenCalled();
  });

  it("explains a pause without echoing a countdown", async () => {
    mockSignIn.mockResolvedValue({ ok: false, code: "locked_out", message: "Too many attempts. Try again in a few minutes." });
    await render(<SignIn />);
    await fill("me@example.com", "wrong");
    await fireEvent.press(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("Too many attempts")).toBeTruthy();
    expect(screen.getByText("Try again in a few minutes.")).toBeTruthy();
  });

  it("offers another try when there was no answer", async () => {
    mockSignIn.mockResolvedValue({ ok: false, message: "Couldn't sign in. Check your connection and try again." });
    await render(<SignIn />);
    await fill("me@example.com", "hunter2");
    await fireEvent.press(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("button", { name: "Try again" })).toBeTruthy();
  });
});

it("releases the sign-in form after a thrown session-adoption failure", async () => {
  mockSignIn.mockRejectedValueOnce(new Error("keychain unavailable")).mockResolvedValue({ ok: true });
  await render(<SignIn />);
  await fireEvent.changeText(screen.getByLabelText("Email"), "me@example.com");
  await fireEvent.changeText(screen.getByLabelText("Password"), "password");
  await fireEvent.press(screen.getByRole("button", { name: "Sign in" }));
  expect(await screen.findByText("Check your connection and try again.")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Try again" }));
  await waitFor(() => expect(mockRelease).toHaveBeenCalledTimes(1));
});


it("starts the enabled growth questions from sign-in account creation", async () => {
  mockConfig.growthOnboarding = true;
  router.push.mockReset();
  await render(<SignIn />);
  await fireEvent.press(screen.getByRole("button", { name: "New here? Create an account" }));
  expect(router.push).toHaveBeenCalledWith("/get-started");
});
