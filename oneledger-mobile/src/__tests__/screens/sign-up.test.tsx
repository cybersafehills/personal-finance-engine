import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import SignUp from "@/app/sign-up";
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
};

describe("Create account screen", () => {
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
