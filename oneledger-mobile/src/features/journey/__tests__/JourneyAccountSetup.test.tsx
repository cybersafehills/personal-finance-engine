// Steps 8 to 15: the account, the code, setup, camp, Automatic Tracking and the plans.
import { connectFakeStore } from "@/test/fake-store";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { act } from "react";
import { router } from "expo-router";
import { Alert, Keyboard, Linking, Platform, StyleSheet } from "react-native";

import Setup from "@/app/setup";
import SignUp from "@/app/sign-up";
import VerifyEmail from "@/app/verify-email";
import { guideStorageKey, readGuides } from "@/features/guides/model";
import { savePendingCheck, saveIosDeviceCredentialId, saveIosSetupDone } from "@/features/ios-shortcuts/store";
import { takeAfterSetupRoute } from "@/features/onboarding/after-setup";

import { setLocale } from "@/i18n";
import en from "@/i18n/messages/en";
import fr from "@/i18n/messages/fr";

import { LEAVE_SETUP } from "../JourneySetup";
import { HIDDEN_FIELD_OPACITY } from "../JourneyVerifyEmail";
import { ACCOUNT_SUB_NO_ANSWERS, COPY, NEED_HINT } from "../steps";

const calls: string[] = [];
const ok = (name: string) => jest.fn(async (..._a: unknown[]) => { calls.push(name); return { ok: true as const }; });
const mockSignUp = jest.fn();
const mockVerify = jest.fn();
const mockSignOut = jest.fn(async () => {});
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
    useIsFocused: () => true,
    useLocalSearchParams: () => ({ email: "me@example.com" }),
  };
});
jest.mock("@/lib/config", () => {
  const actual = jest.requireActual("@/lib/config");
  return { ...actual, isConfigured: true, config: { ...actual.config, journeyOnboarding: true, growthOnboarding: true, apiBaseUrl: "" } };
});
jest.mock("react-native-safe-area-context", () => {
  const { View } = jest.requireActual("react-native");
  const { createContext } = jest.requireActual("react");
  return { SafeAreaView: View, SafeAreaInsetsContext: createContext(null), useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) };
});
const mockStore = new Map<string, string>();
jest.mock("@/lib/device-store", () => ({
  deviceStore: {
    get: async (k: string) => mockStore.get(k) ?? null,
    set: async (k: string, v: string) => { mockStore.set(k, v); },
    remove: async (k: string) => { mockStore.delete(k); },
  },
}));
jest.mock("@/features/auth/SessionProvider", () => ({ useSessionUserId: () => "u1", useSession: () => ({ session: { user: { id: "u1" } }, signUp: (e: string, p: string) => mockSignUp(e, p), verifySignupCode: (e: string, c: string) => mockVerify(e, c), resendSignupCode: jest.fn(), signOut: () => mockSignOut() }) }));
jest.mock("@/features/auth/pending-signup", () => ({ loadPendingSignupDetails: async () => null, savePendingSignup: async () => {} }));
jest.mock("@/features/lock/LockProvider", () => ({ useLock: () => ({ ...mockLock, setEnabled: (v: boolean) => mockSetLock(v), releaseAfterSignIn: jest.fn() }) }));
jest.mock("@/features/capture/capture", () => ({ captureSupported: true, getCaptureHealth: async () => ({ state: "disconnected" }) }));
jest.mock("@/features/pairing/pairing", () => ({ getDeviceStatus: async () => ({ status: "active" }), getShortcutDeliveryStatus: async () => null }));
// The real setup screens have their own tests; here only their place in setup matters.
jest.mock("@/app/(app)/shortcuts", () => { const { Text } = jest.requireActual("react-native"); return { __esModule: true, default: () => <Text>the iPhone setup</Text> }; });
jest.mock("@/app/(app)/connect", () => { const { Text } = jest.requireActual("react-native"); const { useTrackingExit } = jest.requireActual("@/features/tracking/exit"); return { __esModule: true, default: function AndroidSetup() { const leave = useTrackingExit(); return <Text accessibilityRole="button" onPress={leave}>the Android setup</Text>; } }; });
jest.mock("@/features/onboarding/SetupGate", () => ({ useSetupGate: () => ({ loading: false, state: mockSaved, refresh: async () => {} }), useOnboardingIntent: () => mockSaved.intent }));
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
const mockGender = jest.fn(async (..._a: unknown[]) => {});
jest.mock("@/features/profile/gender", () => ({ loadGender: async () => null, saveGender: (...a: unknown[]) => mockGender(...a) }));
jest.mock("@/features/profile/service", () => ({ getProfile: async () => { throw new Error("offline"); }, saveProfile: jest.fn() }));
let mockStyleOn = false;
jest.mock("@/features/pay/launcher", () => ({ showPayButton: () => true }));
jest.mock("@/api/mobile-api", () => ({ fetchPayConfig: async () => ({ ok: true, appExperience: mockStyleOn }), fetchWallets: async () => ({ ok: true, wallets: [] }) }));
const mockSaveStyle = jest.fn(async (..._a: unknown[]) => { calls.push("style"); return true; });
jest.mock("@/features/app-experience/store", () => ({ loadExperience: async () => {}, getExperienceSnapshot: () => ({ account: null }), useExperienceSnapshot: () => ({ saving: false, error: null }), saveAccountExperience: (...a: unknown[]) => mockSaveStyle(...a) }));
jest.mock("@/features/app-experience/discovery", () => ({ hideDiscovery: jest.fn(), recordDiscovery: jest.fn(async () => {}) }));
const mockAddWallet = jest.fn(async (..._a: unknown[]) => { calls.push("wallet"); return { ok: true, id: "w1" }; });
jest.mock("@/features/wallets/actions", () => ({ addWallet: (...a: unknown[]) => mockAddWallet(...a) }));
jest.mock("@/features/wallets/record", () => ({ recordBalance: async () => { calls.push("balance"); return { ok: true }; } }));
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => ({ activeId: "space-1" }) }));
jest.mock("@/features/growth/profile", () => ({ loadGrowthProfile: async () => mockGrowth, loadGrowthPresentation: async () => null, saveGrowthProfile: (x: unknown) => mockSaveGrowth(x), markPaywallSeen: () => mockMarkSeen() }));
jest.mock("@/features/plan/queries", () => ({ loadPlan: async () => ({ plan: mockPlan }), loadCredits: async () => null }));
let mockPlansVisible = true;
jest.mock("@/features/plan/visibility", () => ({ plansVisible: () => mockPlansVisible }));

beforeEach(() => {
  mockStore.clear();
  mockStyleOn = false;
  [mockGender, mockSaveStyle, mockAddWallet].forEach((m) => m.mockClear());
  calls.length = 0;
  [mockProfile, mockPhone, mockPrefs, mockIntent, mockComplete, mockAccount, mockMarkSeen, mockSaveGrowth, mockPush].forEach((m) => m.mockClear());
  mockSignUp.mockReset().mockResolvedValue({ ok: true, needsCode: true });
  mockVerify.mockReset().mockResolvedValue({ ok: true });
  mockHasAccount.mockReset().mockResolvedValue(true);
  mockSetLock.mockReset().mockResolvedValue(true);
  mockGrowth = { ...offered(), paywallSeen: true };
  mockPlan = "free";
  mockPlansVisible = true;
  mockLock = { available: false, enabled: false };
  mockSaved = { step: "profile", firstName: "", lastName: "", countryCode: "RW", currency: null, timezone: null, locale: null, intent: "household" };
  takeAfterSetupRoute();
});

const header = (name: string) => waitFor(() => expect(screen.getByRole("header", { name })).toBeTruthy());
const press = async (name: string) => fireEvent.press(await screen.findByRole("button", { name }));
/** Leaves nothing queued on the fake clock, or every later test waits for it. */
const realTimers = async () => {
  await screen.unmount();
  await act(async () => { jest.runOnlyPendingTimers(); });
  jest.useRealTimers();
};
const TRACKING = en.tutorials.recording;
/** Past camp and Automatic Tracking, which is left for later. */
const fromCamp = async () => { await press("Continue"); await header(TRACKING.journey.title); await press("Skip for now"); };
/** The last page of setup. */
const skipWallets = async () => { await header("Add your wallets"); await press("Skip for now"); };
const offered = () => ({ userId: "u1", answers: { intent: "household" }, selection: { plan: "vip", interval: "monthly" }, source: "recommended", paywallSeen: false, acquisition: {}, analyticsConsent: false });

it.each([["en", en], ["fr", fr]] as const)("opens the Terms of Use from the journey's account step (%s)", async (locale, messages) => {
  const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
  setLocale(locale);
  await render(<SignUp />);
  await fireEvent.press(screen.getByText(messages.common.termsOfUse));
  expect(mockPush).toHaveBeenLastCalledWith("/terms-of-use");
  expect(openURL).not.toHaveBeenCalled();
  openURL.mockRestore();
});

test("creates the account and asks for the code", async () => {
  await render(<SignUp />);
  await header(COPY.account.title);
  expect(screen.getByText("Required")).toBeTruthy();
  expect(screen.getByLabelText(/^Step 1 of 8, required$/)).toBeTruthy();
  expect(screen.getByText("Step 1 of 8")).toBeTruthy();
  const create = screen.getByRole("button", { name: COPY.account.cta });
  expect(create.props.accessibilityState.disabled).toBe(true);
  expect(screen.getByText(NEED_HINT.account)).toBeTruthy();
  await press(COPY.account.cta);
  expect(mockSignUp).not.toHaveBeenCalled();
  await fireEvent.changeText(screen.getByLabelText("Email"), "me@example.com");
  await fireEvent.changeText(screen.getByLabelText("Password"), "abcdefg1");
  await fireEvent.changeText(screen.getByLabelText("Confirm password"), "abcdefg2");
  expect(screen.getByText("Passwords don't match.")).toBeTruthy();
  expect(screen.getByRole("button", { name: COPY.account.cta }).props.accessibilityState.disabled).toBe(true);
  // Return on the keyboard does not get round the off button.
  await fireEvent(screen.getByLabelText("Confirm password"), "submitEditing", { nativeEvent: { text: "abcdefg2" } });
  expect(mockSignUp).not.toHaveBeenCalled();
  await fireEvent.changeText(screen.getByLabelText("Confirm password"), "abcdefg1");
  expect(screen.queryByText("Passwords don't match.")).toBeNull();
  expect(screen.queryByText(NEED_HINT.account)).toBeNull();
  await press(COPY.account.cta);
  await waitFor(() => expect(mockPush).toHaveBeenCalledWith({ pathname: "/verify-email", params: { email: "me@example.com" } }));
});

const DRAFT = "growth.onboarding.draft";
const putDraft = (patch: object) => mockStore.set(DRAFT, JSON.stringify({ v: 1, answers: {}, selection: null, attribution: {}, updatedAt: Date.now(), ...patch }));
const storedDraft = () => JSON.parse(mockStore.get(DRAFT)!);
const CONSENT = "Help improve onboarding by sharing product usage";
/** The pre-account queue, as the chunked store keeps it. */
const queued = async (): Promise<{ event: string; props: Record<string, string> }[]> => {
  const { growthQueueStore } = jest.requireActual("@/features/growth/storage");
  return JSON.parse((await growthQueueStore.get("growth.preaccount.events")) ?? "[]");
};

test("with answers kept, the account says they stay with you", async () => {
  putDraft({ step: "account", answers: { intent: "household", goals: ["save_more"] } });
  await render(<SignUp />);
  await header(COPY.account.title);
  await waitFor(() => expect(screen.getByText(COPY.account.sub)).toBeTruthy());
  expect(screen.queryByText(ACCOUNT_SUB_NO_ANSWERS)).toBeNull();
});

test.each([
  ["skipped the questions", { step: "account", introSkipped: true, introSkippedFrom: "welcome", answers: { goals: ["save_more"] } }],
  ["answered none", { step: "account", answers: {} }],
  ["has no draft at all", null],
])("someone who %s is asked to create an account to start tracking", async (_name, patch) => {
  if (patch) putDraft(patch);
  await render(<SignUp />);
  await header(COPY.account.title);
  await waitFor(() => expect(screen.getByText(ACCOUNT_SUB_NO_ANSWERS)).toBeTruthy());
  expect(screen.queryByText(COPY.account.sub)).toBeNull();
  expect(ACCOUNT_SUB_NO_ANSWERS).not.toMatch(/free/i);
});

test("the measurement checkbox is on the account step, off until ticked, and kept in the draft", async () => {
  putDraft({ step: "account", answers: { intent: "household" } });
  await render(<SignUp />);
  await header(COPY.account.title);
  const box = () => screen.getByRole("checkbox", { name: CONSENT });
  await waitFor(() => expect(box().props.accessibilityState).toMatchObject({ checked: false, disabled: false }));
  await fireEvent.press(box());
  await waitFor(() => expect(box().props.accessibilityState.checked).toBe(true));
  expect(storedDraft()).toMatchObject({ analyticsConsent: true, step: "account", answers: { intent: "household" } });
  // Answering every question is reported once the person agrees, and waits on the phone for the account.
  await waitFor(async () => expect(await queued()).toEqual(expect.arrayContaining([expect.objectContaining({ event: "onboarding_step_completed", props: { step: "intro" } })])));
  await fireEvent.press(box());
  await waitFor(() => expect(box().props.accessibilityState.checked).toBe(false));
  expect(storedDraft().analyticsConsent).toBe(false);
  // Taken back: nothing stays queued.
  await waitFor(async () => expect(await queued()).toEqual([]));
});

test("a skip is reported, with the screen it came from, only once the person agrees", async () => {
  putDraft({ step: "account", introSkipped: true, introSkippedFrom: "value" });
  await render(<SignUp />);
  await header(COPY.account.title);
  await waitFor(() => expect(screen.getByRole("checkbox", { name: CONSENT }).props.accessibilityState.disabled).toBe(false));
  expect(await queued()).toEqual([]);
  await fireEvent.press(screen.getByRole("checkbox", { name: CONSENT }));
  await waitFor(async () => expect((await queued()).map((e) => [e.event, e.props.step])).toEqual([["onboarding_step_skipped", "intro_from_value"]]));
});

test("the account step has no Skip to sign-up, and never asks iOS for a new password", async () => {
  await render(<SignUp />);
  await header(COPY.account.title);
  expect(screen.queryByRole("button", { name: "Skip to sign-up" })).toBeNull();
  for (const name of ["Password", "Confirm password"]) {
    const field = screen.getByLabelText(name);
    expect([field.props.textContentType, field.props.autoComplete]).toEqual(["password", "password"]);
  }
  expect(screen.getByLabelText("Email").props.textContentType).toBe("username");
});

test("a password emptied on screen without a change event is not used", async () => {
  await render(<SignUp />);
  await header(COPY.account.title);
  await fireEvent.changeText(screen.getByLabelText("Email"), "me@example.com");
  // As iOS's Strong Password sheet did: both fields filled with a password the person never saw...
  await fireEvent.changeText(screen.getByLabelText("Password"), "Gen3rated-Pw");
  await fireEvent.changeText(screen.getByLabelText("Confirm password"), "Gen3rated-Pw");
  expect(screen.getByRole("button", { name: COPY.account.cta }).props.accessibilityState.disabled).toBe(false);
  // ...then emptied natively. Typing ends with the field's real, empty text.
  await fireEvent(screen.getByLabelText("Password"), "endEditing", { nativeEvent: { text: "" } });
  expect(screen.getByLabelText("Password").props.value).toBe("");
  expect(screen.getByLabelText("Confirm password").props.value).toBe("");
  expect(screen.getByRole("button", { name: COPY.account.cta }).props.accessibilityState.disabled).toBe(true);
  await press(COPY.account.cta);
  expect(mockSignUp).not.toHaveBeenCalled();
});

test("changing the first password empties a confirmation that no longer matches", async () => {
  await render(<SignUp />);
  await header(COPY.account.title);
  await fireEvent.changeText(screen.getByLabelText("Password"), "abcdefg1");
  await fireEvent.changeText(screen.getByLabelText("Confirm password"), "abcdefg1");
  await fireEvent.changeText(screen.getByLabelText("Password"), "abcdefg12");
  expect(screen.getByLabelText("Confirm password").props.value).toBe("");
});

test("Return moves from email to password to confirmation", async () => {
  await render(<SignUp />);
  await header(COPY.account.title);
  expect(screen.getByLabelText("Email").props.returnKeyType).toBe("next");
  expect(screen.getByLabelText("Email").props.submitBehavior).toBe("submit");
  expect(screen.getByLabelText("Password").props.returnKeyType).toBe("next");
  expect(screen.getByLabelText("Confirm password").props.returnKeyType).toBe("go");
});

test("while the keyboard is up, only the main button stays below the form", async () => {
  const listeners: Record<string, () => void> = {};
  const spy = jest.spyOn(Keyboard, "addListener").mockImplementation(((name: string, run: () => void) => { listeners[name] = run; return { remove: jest.fn() }; }) as never);
  try {
    await render(<SignUp />);
    await header(COPY.account.title);
    expect(screen.getByRole("button", { name: "Already have an account? Sign in" })).toBeTruthy();
    expect(screen.getByText(NEED_HINT.account)).toBeTruthy();
    await act(async () => listeners.keyboardWillShow());
    expect(screen.queryByRole("button", { name: "Already have an account? Sign in" })).toBeNull();
    expect(screen.queryByText(NEED_HINT.account)).toBeNull();
    expect(screen.getByRole("button", { name: COPY.account.cta }).props.accessibilityState.disabled).toBe(true);
    await act(async () => listeners.keyboardWillHide());
    expect(screen.getByRole("button", { name: "Already have an account? Sign in" })).toBeTruthy();
  } finally {
    spy.mockRestore();
  }
});

test("both password fields can be shown and hidden", async () => {
  await render(<SignUp />);
  await header(COPY.account.title);
  expect(screen.getByLabelText("Password").props.secureTextEntry).toBe(true);
  expect(screen.getByLabelText("Confirm password").props.secureTextEntry).toBe(true);
  await fireEvent.press(screen.getByRole("button", { name: "Show password" }));
  expect(screen.getByLabelText("Password").props.secureTextEntry).toBe(false);
  expect(screen.getByLabelText("Confirm password").props.secureTextEntry).toBe(true);
  await fireEvent.press(screen.getByRole("button", { name: "Show confirm password" }));
  expect(screen.getByLabelText("Confirm password").props.secureTextEntry).toBe(false);
  await fireEvent.press(screen.getByRole("button", { name: "Hide password" }));
  expect(screen.getByLabelText("Password").props.secureTextEntry).toBe(true);
});

test("the code's own field is unseen, so each digit shows once, in its box", async () => {
  await render(<VerifyEmail />);
  await header(COPY.verify.title);
  const field = screen.getByLabelText("Verification code");
  const style = StyleSheet.flatten(field.props.style);
  expect(style.opacity).toBe(HIDDEN_FIELD_OPACITY);
  expect(style.opacity).toBeGreaterThan(0.01);
  expect(style.opacity).toBeLessThan(0.05);
  await fireEvent.changeText(field, "123456");
  expect(screen.getAllByText("1", { includeHiddenElements: true })).toHaveLength(1);
});

test("keeps Confirm off until all six digits are in", async () => {
  await render(<VerifyEmail />);
  await header(COPY.verify.title);
  const confirm = screen.getByRole("button", { name: COPY.verify.cta });
  await fireEvent.changeText(screen.getByLabelText("Verification code"), "1234");
  expect(confirm.props.accessibilityState.disabled).toBe(true);
  await fireEvent.changeText(screen.getByLabelText("Verification code"), "123 456");
  await press(COPY.verify.cta);
  await waitFor(() => expect(mockVerify).toHaveBeenCalledWith("me@example.com", "123456"));
});

test("the code step has a back arrow to the account step", async () => {
  await render(<VerifyEmail />);
  await header(COPY.verify.title);
  await press("Back");
  expect(router.back).toHaveBeenCalled();
});

test("back on the name step asks before leaving setup, and signs out only when confirmed", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  await render(<Setup />);
  await header(COPY.name.title);
  await press("Back");
  expect(alert).toHaveBeenCalledWith(LEAVE_SETUP.title, LEAVE_SETUP.message, expect.any(Array));
  expect(mockSignOut).not.toHaveBeenCalled();
  const buttons = alert.mock.calls[0][2] as { text: string; onPress?: () => void }[];
  buttons.find((b) => b.text === LEAVE_SETUP.leave)?.onPress?.();
  expect(mockSignOut).toHaveBeenCalledTimes(1);
  alert.mockRestore();
});

test("saves name and money settings, shows camp and finishes without plans", async () => {
  await render(<Setup />);
  await header(COPY.name.title);
  expect(screen.getByRole("button", { name: COPY.name.cta }).props.accessibilityState.disabled).toBe(true);
  expect(screen.getByText(NEED_HINT.name)).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText("First name"), "   ");
  expect(screen.getByRole("button", { name: COPY.name.cta }).props.accessibilityState.disabled).toBe(true);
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
  // Rwanda and RWF are saved without being asked for, or shown back as an answer.
  expect(screen.queryByText("Currency")).toBeNull();
  await press(COPY.preferences.cta);
  await header("Aline, you've reached camp");
  expect(screen.queryByText("Country")).toBeNull();
  expect(screen.queryByText("Currency")).toBeNull();
  await fromCamp();
  await skipWallets();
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

test("shows the plans screen before finishing, keeps a changed choice and marks them seen first", async () => {
  mockSaved.step = "setup";
  mockGrowth = offered();
  await render(<Setup />);
  await fromCamp();
  await header("OneLedger Personal");
  expect(mockComplete).not.toHaveBeenCalled();
  await press("For a business? See Business");
  await press("Continue with Free");
  await skipWallets();
  await waitFor(() => expect(mockComplete).toHaveBeenCalled());
  expect(calls).toEqual(["choice", "seen", "complete"]);
  expect(mockSaveGrowth).toHaveBeenCalledWith(expect.objectContaining({ selection: { plan: "business", interval: "yearly" }, source: "explicit" }));
});

test("the plans open on Personal even when the account is for a business", async () => {
  mockSaved.step = "setup";
  mockSaved.intent = "business";
  mockGrowth = null;
  await render(<Setup />);
  await fromCamp();
  await header("OneLedger Personal");
  expect(screen.getByRole("button", { name: "For a business? See Business" })).toBeTruthy();
});

test("asks for the style and theme, then the plans, then the wallets, and only then opens the app", async () => {
  mockStyleOn = true;
  mockSaved.step = "setup";
  mockGrowth = { ...offered(), answers: { intent: "household", providers: ["mtn_momo", "airtel_money"] } };
  await render(<Setup />);
  await fromCamp();
  await header("How should OneLedger look?");
  await fireEvent.press(screen.getByRole("radio", { name: "Minimal" }));
  await press("Start with Minimal");
  await header("OneLedger Personal");
  expect(mockSaveStyle).toHaveBeenCalledWith("u1", "express");
  await press("Continue with Free");
  await header("Add your wallets");
  expect(mockComplete).not.toHaveBeenCalled();
  await fireEvent.changeText(await screen.findByLabelText("MTN MoMo balance now (RWF)"), "1000");
  await fireEvent.changeText(screen.getByLabelText("Airtel Money balance now (RWF)"), "2000");
  await press("Save my wallets");
  await waitFor(() => expect(mockComplete).toHaveBeenCalled());
  expect(calls).toEqual(["style", "seen", "wallet", "balance", "wallet", "balance", "complete"]);
  // Nothing is left to ask once the app opens.
  expect(takeAfterSetupRoute()).toBeNull();
});

test("asks Male or Female beside the name, saves the answer, and never needs one", async () => {
  await render(<Setup />);
  await header(COPY.name.title);
  await fireEvent.changeText(screen.getByLabelText("First name"), "Yves");
  expect(screen.getByRole("button", { name: COPY.name.cta }).props.accessibilityState.disabled).toBe(false);
  expect(screen.getByRole("radio", { name: "Female" })).toBeTruthy();
  await fireEvent.press(screen.getByRole("radio", { name: "Male" }));
  mockGender.mockRejectedValueOnce(new Error("offline"));
  await press(COPY.name.cta);
  // A gender that couldn't be saved holds nobody back.
  await header(COPY.phone.title);
  expect(mockGender).toHaveBeenCalledWith("u1", "male");
});

test("never shows plans while they cannot be bought", async () => {
  mockPlansVisible = false;
  mockSaved.step = "setup";
  mockGrowth = offered();
  await render(<Setup />);
  await header("You've reached camp");
  await fromCamp();
  await skipWallets();
  await waitFor(() => expect(mockComplete).toHaveBeenCalled());
  expect(screen.queryByRole("header", { name: /^OneLedger/ })).toBeNull();
  expect(mockMarkSeen).not.toHaveBeenCalled();
});

test("subscribing inside setup finishes setup once", async () => {
  const store = connectFakeStore();
  mockSaved.step = "setup";
  mockGrowth = offered();
  await render(<Setup />);
  await fromCamp();
  await header("OneLedger Personal");
  await press("Continue with Personal");
  await press("Subscribe to Personal");
  await skipWallets();
  await waitFor(() => expect(mockComplete).toHaveBeenCalled());
  expect(store.purchase).toHaveBeenCalledTimes(1);
  expect(mockMarkSeen).toHaveBeenCalledTimes(1);
  expect(mockComplete).toHaveBeenCalledTimes(1);
});

test("never shows plans to a paid Space", async () => {
  mockSaved.step = "setup";
  mockGrowth = offered();
  mockPlan = "household";
  await render(<Setup />);
  await fromCamp();
  await skipWallets();
  await waitFor(() => expect(mockComplete).toHaveBeenCalled());
  expect(mockMarkSeen).not.toHaveBeenCalled();
});

describe("Automatic Tracking in setup", () => {
  beforeEach(() => { mockSaved.step = "setup"; });

  test("comes right after camp and can be skipped, and Home then goes on from there", async () => {
    await render(<Setup />);
    await fromCamp();
    await skipWallets();
    await waitFor(() => expect(mockComplete).toHaveBeenCalled());
    expect(takeAfterSetupRoute()).toBeNull();
    // The pictures were shown here, so Home offers the setup itself.
    expect(readGuides(mockStore.get(guideStorageKey("u1"))!).progress.recording?.status).toBe("completed");
  });

  test("asks for the MTN account first when there is none, then opens the real setup", async () => {
    mockHasAccount.mockResolvedValue(false);
    await render(<Setup />);
    await press("Continue");
    await press(TRACKING.setUp);
    await header("Which account are your messages for?");
    await press("Add account and continue");
    expect(await screen.findByText("the iPhone setup")).toBeTruthy();
    expect(mockAccount).toHaveBeenCalledWith({ name: "MTN MoMo (Primary)", provider: "mtn_momo", currency: "RWF" });
    expect(mockComplete).not.toHaveBeenCalled();
  });

  test("the setup can be left half way, with Back or Skip", async () => {
    await render(<Setup />);
    await press("Continue");
    await press(TRACKING.setUp);
    expect(await screen.findByText("the iPhone setup")).toBeTruthy();
    await press("Back");
    await press(TRACKING.setUp);
    await screen.findByText("the iPhone setup");
    await press("Skip for now");
    await header("Add your wallets");
  });

  test("goes on once the last step is done, and says only a real message proves it", async () => {
    await render(<Setup />);
    await press("Continue");
    await press(TRACKING.setUp);
    await screen.findByText("the iPhone setup");
    await act(async () => { await saveIosDeviceCredentialId("device"); await saveIosSetupDone("device"); });
    await header(en.connect.iphone.allSet);
    expect(screen.queryByText("the iPhone setup")).toBeNull();
    expect(screen.getByText(en.connect.iphone.completeDetail)).toBeTruthy();
    await press("Continue");
    await header("Add your wallets");
    // Back to the step: nothing is left to set up.
    await press("Back");
    await header(TRACKING.journey.title);
    await screen.findByRole("button", { name: "Continue" });
    expect(screen.queryByRole("button", { name: TRACKING.setUp })).toBeNull();
  });

  test("reopens on the check that was under way when iOS closed the app", async () => {
    await savePendingCheck({ sessionId: "s1", expiresAtIso: new Date(Date.now() + 60000).toISOString() });
    await render(<Setup />);
    expect(await screen.findByText("the iPhone setup")).toBeTruthy();
  });

  test("opens the Android setup on Android, whose own buttons lead on", async () => {
    jest.replaceProperty(Platform, "OS", "android");
    try {
      await render(<Setup />);
      await press("Continue");
      await press(TRACKING.setUp);
      await press("the Android setup");
      await header("Add your wallets");
    } finally { jest.restoreAllMocks(); }
  });

  test("says so when the accounts cannot be checked", async () => {
    mockHasAccount.mockResolvedValue(null);
    await render(<Setup />);
    await press("Continue");
    await press(TRACKING.setUp);
    expect(await screen.findByText(en.setup.accountsUnchecked)).toBeTruthy();
  });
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

test("in French, the account step has its confirm field, consent, hint and post-skip subtitle", async () => {
  setLocale("fr", { persist: false });
  putDraft({ step: "account", introSkipped: true });
  await render(<SignUp />);
  await header(fr.steps.account.title);
  await waitFor(() => expect(screen.getByText(fr.signUp.subNoAnswers)).toBeTruthy());
  expect(screen.getByText("Étape 1 sur 8")).toBeTruthy();
  expect(screen.getByLabelText("Étape 1 sur 8, obligatoire")).toBeTruthy();
  expect(screen.getByText("Obligatoire")).toBeTruthy();
  expect(screen.getByText(fr.signUp.hint)).toBeTruthy();
  expect(screen.getByRole("checkbox", { name: fr.questions.consentLabel })).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText(fr.common.password), "abcdefg1");
  await fireEvent.changeText(screen.getByLabelText(fr.common.confirmPassword), "abcdefg2");
  expect(screen.getByText(fr.registration.passwordsDiffer)).toBeTruthy();
  expect(screen.getByRole("button", { name: fr.common.showPassword })).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: fr.common.showConfirmPassword }));
  expect(screen.getByRole("button", { name: fr.common.hideConfirmPassword })).toBeTruthy();
});

test("in French, the code step says what it waits for", async () => {
  setLocale("fr", { persist: false });
  await render(<VerifyEmail />);
  await header(fr.steps.verify.title);
  expect(screen.getByText(fr.verify.hint)).toBeTruthy();
  expect(screen.getByRole("button", { name: fr.common.back })).toBeTruthy();
});

test("in French, leaving setup is asked in French", async () => {
  setLocale("fr", { persist: false });
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  await render(<Setup />);
  await header(fr.steps.name.title);
  expect(screen.getByText(fr.setup.nameHint)).toBeTruthy();
  await press(fr.common.back);
  expect(alert).toHaveBeenCalledWith(fr.setup.leaveTitle, fr.setup.leaveMessage, expect.any(Array));
  expect((alert.mock.calls[0][2] as { text: string }[]).map((b) => b.text)).toEqual([fr.setup.stay, fr.setup.leave]);
  alert.mockRestore();
});

// Last in the file: it runs on a fake clock, which React's queue doesn't fully leave behind.
test("the X on the plans goes on to the wallets, not into the app", async () => {
  mockSaved.step = "setup";
  mockGrowth = offered();
  jest.useFakeTimers();
  try {
    await render(<Setup />);
    await header("You've reached camp");
    const wait = (ms: number) => act(async () => { jest.advanceTimersByTime(ms); });
    await fireEvent.press(screen.getByRole("button", { name: "Continue" }));
    await fireEvent.press(screen.getByRole("button", { name: "Skip for now" }));
    await wait(0);
    // The X is there at once, setup included.
    await fireEvent.press(screen.getByRole("button", { name: "Close plans" }));
    await wait(0);
    expect(screen.getByRole("header", { name: "Add your wallets" })).toBeTruthy();
    expect(mockComplete).not.toHaveBeenCalled();
  } finally { await realTimers(); }
});
