import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { SignInGreeting } from "@/features/brand/SignInGreeting";
import { armGreeting, endGreeting, getGreeting } from "@/features/brand/signin-greeting";

const mockUser = { created_at: "2026-01-01T00:00:00Z" };
let mockGuides: null | { ready: boolean; active: boolean; state: { welcomeSeen: boolean } } = null;
jest.mock("expo-router", () => ({ useFocusEffect: () => {}, usePathname: () => "/" }));
jest.mock("@/features/auth/SessionProvider", () => ({ useSession: () => ({ session: { user: mockUser } }) }));
jest.mock("@/features/guides/context", () => ({ useGuides: () => mockGuides }));

describe("SignInGreeting", () => {
  beforeEach(() => {
    endGreeting();
    mockGuides = null;
    mockUser.created_at = "2026-01-01T00:00:00Z";
  });

  it("shows nothing for a restored session", async () => {
    await render(<SignInGreeting />);
    expect(screen.queryByText(/Welcome back/)).toBeNull();
  });

  it("greets once after an explicit sign-in and can be dismissed", async () => {
    armGreeting();
    await render(<SignInGreeting />);
    expect(screen.getByText(/Welcome back/)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Dismiss welcome" }));
    expect(screen.queryByText(/Welcome back/)).toBeNull();
    expect(getGreeting()).toBe("idle");
  });

  it("waits for saved guide progress before deciding", async () => {
    mockGuides = { ready: false, active: false, state: { welcomeSeen: false } };
    armGreeting();
    await render(<SignInGreeting />);
    expect(screen.queryByText(/Welcome back/)).toBeNull();
    expect(getGreeting()).toBe("pending");
  });

  it("gives way to the first-run introduction on a new account", async () => {
    mockUser.created_at = new Date(Date.now() - 60_000).toISOString();
    mockGuides = { ready: true, active: false, state: { welcomeSeen: false } };
    armGreeting();
    await render(<SignInGreeting />);
    await act(async () => {});
    expect(screen.queryByText(/Welcome back/)).toBeNull();
    expect(getGreeting()).toBe("idle");
  });
});
