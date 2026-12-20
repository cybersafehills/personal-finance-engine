// Steps 8 to 15: the account, the code, setup, camp and the plans.
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import Setup from "@/app/setup";
import SignUp from "@/app/sign-up";
import VerifyEmail from "@/app/verify-email";
import { takeAfterSetupRoute } from "@/features/onboarding/after-setup";

import fr from "@/i18n/messages/fr";

import { COPY } from "../steps";

const calls: string[] = [];
const ok = (name: string) => jest.fn(async (..._a: unknown[]) => { calls.push(name); return { ok: true as const }; });
const mockSignUp = jest.fn();
const mockVerify = jest.fn();
const mockProfile = ok("profile");
const mockPrefs = ok("preferences");
const mockIntent = ok("intent");
const mockComplete = ok("complete");
const mockAccount = ok("account");
const mockPhone = ok("phone");
const mockHasAccount = jest.fn();
const mockSetLock = jest.fn();
const mockMarkSeen = jest.fn(async () => { calls.push("seen"); });
const mockSaveGrowth = jest.fn(async (..._a: unknown[]) => { calls.push("choice"); });
const mockPush = jest.fn();
let mockGrowth: object | null;
let mockPlan: string;
let mockLock: { available: boolean; enabled: boolean };
let mockSaved: { step: string; firstName: string; lastName: string; countryCode: string; currency: string | null; timezone: string | null; locale: string | null; intent: string | null };

jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return {
    router: { push: (p: unknown) => mockPush(p), replace: jest.fn(), back: jest.fn(), canGoBack: () => true, dismissTo: jest.fn() },
    Stack: { Screen: () => null },
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
    useLocalSearchParams: () => ({ email: "me@example.com" }),
  };
});
jest.mock("@/lib/config", () => {
  const actual = jest.requireActual("@/lib/config");
  return { ...actual, isConfigured: true, config: { ...actual.config, journeyOnboarding: true, growthOnboarding: true, apiBaseUrl: "" } };
});
jest.mock("react-native-safe-area-context", () => {
  const { View } = jest.requireActual("react-native");
  return { SafeAreaView: View, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) };
});
jest.mock("@/features/auth/SessionProvider", () => ({ useSession: () => ({ signUp: (e: string, p: string) => mockSignUp(e, p), verifySignupCode: (e: string, c: string) => mockVerify(e, c), resendSignupCode: jest.fn() }) }));
jest.mock("@/features/auth/pending-signup", () => ({ loadPendingSignupDetails: async () => null, savePendingSignup: async () => {} }));
jest.mock("@/features/lock/LockProvider", () => ({ useLock: () => ({ ...mockLock, setEnabled: (v: boolean) => mockSetLock(v), releaseAfterSignIn: jest.fn() }) }));
jest.mock("@/features/capture/capture", () => ({ captureSupported: true }));
jest.mock("@/features/onboarding/SetupGate", () => ({ useSetupGate: () => ({ loading: false, state: mockSaved, refresh: async () => {} }) }));
jest.mock("@/features/onboarding/service", () => ({
  saveProfile: (x: unknown) => mockProfile(x),
  saveContactPhone: (x: unknown) => mockPhone(x),
  savePreferences: (x: unknown) => mockPrefs(x),
  saveIntent: (x: unknown) => mockIntent(x),
  completeSetup: () => mockComplete(),
  hasAccount: () => mockHasAccount(),
  createFirstAccount: (x: unknown) => mockAccount(x),
}));
jest.mock("@/features/onboarding/phone-verification", () => ({ sendPhoneCode: async () => ({ kind: "unavailable" }), checkPhoneCode: jest.fn(), makePhonePrimary: jest.fn() }));
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => ({ activeId: "space-1" }) }));
jest.mock("@/features/growth/profile", () => ({ loadGrowthProfile: async () => mockGrowth, saveGrowthProfile: (x: unknown) => mockSaveGrowth(x), markPaywallSeen: () => mockMarkSeen() }));
jest.mock("@/features/plan/queries", () => ({ loadPlan: async () => ({ plan: mockPlan }) }));
let mockPlansVisible = true;
jest.mock("@/features/plan/visibility", () => ({ plansVisible: () => mockPlansVisible }));

beforeEach(() => {
  calls.length = 0;
  [mockProfile, mockPhone, mockPrefs, mockIntent, mockComplete, mockAccount, mockMarkSeen, mockSaveGrowth, mockPush].forEach((m) => m.mockClear());
  mockSignUp.mockReset().mockResolvedValue({ ok: true, needsCode: true });
  mockVerify.mockReset().mockResolvedValue({ ok: true });
  mockHasAccount.mockReset().mockResolvedValue(true);
  mockSetLock.mockReset().mockResolvedValue(true);
  mockGrowth = null;
  mockPlan = "free";
  mockPlansVisible = true;
  mockLock = { available: false, enabled: false };
  mockSaved = { step: "profile", firstName: "", lastName: "", countryCode: "RW", currency: null, timezone: null, locale: null, intent: "household" };
  takeAfterSetupRoute();
});

const header = (name: string) => waitFor(() => expect(screen.getByRole("header", { name })).toBeTruthy());
const press = async (name: string) => fireEvent.press(await screen.findByRole("button", { name }));
const offered = () => ({ userId: "u1", answers: { intent: "household" }, selection: { plan: "vip", interval: "monthly" }, source: "recommended", paywallSeen: false, acquisition: {}, analyticsConsent: false });

test("creates the account and asks for the code", async () => {
  await render(<SignUp />);
  await header(COPY.account.title);
  await press(COPY.account.cta);
  expect(mockSignUp).not.toHaveBeenCalled();
  await fireEvent.changeText(screen.getByLabelText("Email"), "me@example.com");
  await fireEvent.changeText(screen.getByLabelText("Password"), "abcdefg1");
  await press(COPY.account.cta);
  await waitFor(() => expect(mockPush).toHaveBeenCalledWith({ pathname: "/verify-email", params: { email: "me@example.com" } }));
});

test("keeps Confirm off until all eight digits are in", async () => {
  await render(<VerifyEmail />);
  await header(COPY.verify.title);
  const confirm = screen.getByRole("button", { name: COPY.verify.cta });
  await fireEvent.changeText(screen.getByLabelText("Verification code"), "1234");
  expect(confirm.props.accessibilityState.disabled).toBe(true);
  await fireEvent.changeText(screen.getByLabelText("Verification code"), "1234 5678");
  await press(COPY.verify.cta);
  await waitFor(() => expect(mockVerify).toHaveBeenCalledWith("me@example.com", "12345678"));
});

test("saves name and money settings, shows camp and finishes without plans", async () => {
  await render(<Setup />);
  await header(COPY.name.title);
  await fireEvent.changeText(screen.getByLabelText("First name"), "Aline");
  await press(COPY.name.cta);
  await header(COPY.phone.title);
  await fireEvent.changeText(screen.getByLabelText("Mobile number"), "12");
  await press(COPY.phone.cta);
  expect(await screen.findByText(/Check the number/)).toBeTruthy();
  expect(mockPhone).not.toHaveBeenCalled();
  await fireEvent.changeText(screen.getByLabelText("Mobile number"), "0788 123 456");
  await press(COPY.phone.cta);
  await header(COPY.preferences.title);
  await press(COPY.preferences.cta);
  await header("Aline, you've reached camp");
  await press("Continue to my finances");
  await waitFor(() => expect(mockComplete).toHaveBeenCalled());
  expect(calls).toEqual(["profile", "phone", "preferences", "complete"]);
  expect(mockPhone).toHaveBeenCalledWith("+250788123456");
  expect(mockProfile).toHaveBeenCalledWith({ firstName: "Aline", lastName: "", countryCode: "RW", locale: "en" });
  expect(mockPrefs).toHaveBeenCalledWith({ currency: "RWF", timezone: "Africa/Kigali", locale: "en" });
});

test("asks what brings them only when no answer was saved", async () => {
  mockSaved.step = "setup";
  mockSaved.intent = null;
  await render(<Setup />);
  await header("What brings you here?");
  await press("Continue");
  await waitFor(() => expect(mockIntent).toHaveBeenCalledWith("personal"));
});

test("offers the app lock when the phone has one, and it can be skipped", async () => {
  mockSaved.step = "setup";
  mockLock = { available: true, enabled: false };
  mockSetLock.mockResolvedValue(false);
  await render(<Setup />);
  await header(COPY.lock.title);
  await press(COPY.lock.cta);
  expect(await screen.findByText("App lock was not turned on. Try again, or choose Not now.")).toBeTruthy();
  await press(COPY.lock.skip!);
  await header("You've reached camp");
});

test("shows plans before finishing, keeps a changed choice and marks them seen first", async () => {
  mockSaved.step = "setup";
  mockGrowth = offered();
  await render(<Setup />);
  await press(COPY.ready.cta);
  await header(COPY.plans.title);
  expect(mockComplete).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole("radio", { name: /Business/ }));
  await press(COPY.plans.cta);
  await waitFor(() => expect(mockComplete).toHaveBeenCalled());
  expect(calls).toEqual(["choice", "seen", "complete"]);
  expect(mockSaveGrowth).toHaveBeenCalledWith(expect.objectContaining({ selection: { plan: "business", interval: "monthly" }, source: "explicit" }));
});

test("never shows plans while they cannot be bought", async () => {
  mockPlansVisible = false;
  mockSaved.step = "setup";
  mockGrowth = offered();
  await render(<Setup />);
  await header("You've reached camp");
  await press("Continue to my finances");
  await waitFor(() => expect(mockComplete).toHaveBeenCalled());
  expect(screen.queryByRole("header", { name: COPY.plans.title })).toBeNull();
  expect(mockMarkSeen).not.toHaveBeenCalled();
});

test("never shows plans to a paid Space", async () => {
  mockSaved.step = "setup";
  mockGrowth = offered();
  mockPlan = "household";
  await render(<Setup />);
  await press("Continue to my finances");
  await waitFor(() => expect(mockComplete).toHaveBeenCalled());
  expect(mockMarkSeen).not.toHaveBeenCalled();
});

test("adds the MTN account first when recording is chosen, then opens the connect screen", async () => {
  mockSaved.step = "setup";
  mockHasAccount.mockResolvedValue(false);
  await render(<Setup />);
  await press("Set up automatic recording");
  await header("Which account are your messages for?");
  await press("Add account and continue");
  await waitFor(() => expect(mockComplete).toHaveBeenCalled());
  expect(mockAccount).toHaveBeenCalledWith({ name: "MTN MoMo (Primary)", provider: "mtn_momo", currency: "RWF" });
  expect(takeAfterSetupRoute()).toMatch(/^\/(shortcuts|connect)$/);
});

test("offers the number again after closing the app, and it can be left for later", async () => {
  mockSaved.step = "preferences";
  await render(<Setup />);
  await header(COPY.phone.title);
  await press(COPY.phone.skip!);
  await header(COPY.preferences.title);
  expect(mockPhone).not.toHaveBeenCalled();
});

test("switches setup to French the moment Français is chosen, and saves that language", async () => {
  await render(<Setup />);
  await header(COPY.name.title);
  await fireEvent.press(screen.getByRole("radio", { name: "Français" }));
  await header(fr.steps.name.title);
  await fireEvent.changeText(screen.getByLabelText(fr.setup.firstName), "Aline");
  await press(fr.steps.name.cta);
  await waitFor(() => expect(mockProfile).toHaveBeenCalledWith(expect.objectContaining({ firstName: "Aline", locale: "fr" })));
  await header(fr.steps.phone.title);
  expect(screen.getByRole("button", { name: fr.steps.phone.skip! })).toBeTruthy();
});
