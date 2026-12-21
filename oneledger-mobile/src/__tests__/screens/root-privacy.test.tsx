import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

import RootLayout from "@/app/_layout";

// The real root layout, so this fails if it stops telling PrivacyProvider who is signed in.
let mockUserId = "alice";
let mockReadFails = false;
const mockValues = new Map<string, string>();
const mockChildren = ({ children }: { children?: ReactNode }) => children;

jest.mock("expo-font", () => ({ useFonts: () => [true, null] }));
jest.mock("expo-router", () => {
  const { Button, MoneyAmount } = jest.requireActual("@/components/ds");
  const { usePrivacy } = jest.requireActual("@/features/privacy/PrivacyProvider");
  function Stack() {
    const privacy = usePrivacy();
    return <><MoneyAmount amountRwf={1234} currency="USD" /><Button label="Eye" onPress={privacy.toggleAmountsHidden} /></>;
  }
  Stack.Screen = function Screen() { return null; };
  Stack.Protected = function Protected() { return null; };
  return { Stack, router: { push: jest.fn(), replace: jest.fn(), navigate: jest.fn() }, useRouter: () => ({}), useSegments: () => [], usePathname: () => "/" };
});
jest.mock("@/lib/device-store", () => ({ deviceStore: {
  get: async (key: string) => { if (mockReadFails) throw new Error("unreadable"); return mockValues.get(key) ?? null; },
  set: async (key: string, value: string) => { mockValues.set(key, value); },
  remove: async (key: string) => { mockValues.delete(key); },
} }));
jest.mock("@/features/auth/SessionProvider", () => ({
  SessionProvider: (p: { children?: ReactNode }) => mockChildren(p),
  useSession: () => ({ loading: false, startupError: null, retrySession: jest.fn(), session: { user: { id: mockUserId } }, mfaRequired: false }),
}));
jest.mock("@/features/lock/LockProvider", () => ({
  LockProvider: (p: { children?: ReactNode }) => mockChildren(p),
  useLock: () => ({ loading: false, locked: false, obscured: false }),
}));
jest.mock("@/offline/OfflineProvider", () => ({ OfflineProvider: (p: { children?: ReactNode }) => mockChildren(p) }));
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ ActiveSpaceProvider: (p: { children?: ReactNode }) => mockChildren(p), useActiveSpace: () => ({ activeId: "space" }) }));
jest.mock("@/features/onboarding/SetupGate", () => ({
  SetupGateProvider: (p: { children?: ReactNode }) => mockChildren(p),
  useSetupGate: () => ({ status: "ready", loading: false, required: false, needed: false }),
}));
jest.mock("@/theme/NavigationTheme", () => ({ NavigationTheme: (p: { children?: ReactNode }) => mockChildren(p) }));
jest.mock("@/features/lock/useLockOnlyWhenSignedIn", () => ({ useLockOnlyWhenSignedIn: () => {} }));
jest.mock("@/features/native-actions/useOpenPendingLink", () => ({ useOpenPendingLink: () => {} }));
jest.mock("@/features/push/PushRevocationRetry", () => ({ PushRevocationRetry: () => null }));
jest.mock("@/features/plan/AppleStoreSession", () => ({ AppleStoreSession: () => null }));
jest.mock("@/features/credits/AppleCreditsSession", () => ({ AppleCreditsSession: () => null }));
jest.mock("@/features/growth/GrowthSession", () => ({ GrowthSession: () => null }));
jest.mock("@/offline/FirstSync", () => ({ FirstSync: () => null }));
jest.mock("@/features/app-update/AppUpdatePrompt", () => ({ AppUpdatePrompt: () => null }));

beforeEach(() => { mockUserId = "alice"; mockReadFails = false; mockValues.clear(); });

it("keeps the hide-amounts choice after a restart, and does not give it to the next person", async () => {
  const first = await render(<RootLayout />);
  expect(await screen.findByText("+USD 12.34")).toBeTruthy();
  await fireEvent.press(screen.getByText("Eye"));
  await waitFor(() => expect(mockValues.get("oneledger.privacy.alice")).toContain('"hidden":true'));
  await first.unmount();

  const second = await render(<RootLayout />);
  await waitFor(() => expect(screen.getByLabelText("Amount hidden")).toBeTruthy());
  await second.unmount();

  mockUserId = "bob";
  await render(<RootLayout />);
  expect(await screen.findByText("+USD 12.34")).toBeTruthy();
});

it.each(["failed", "corrupt"])("hides amounts after a %s read, and one tap shows them", async (kind) => {
  if (kind === "failed") mockReadFails = true;
  else mockValues.set("oneledger.privacy.alice", "{not json");
  await render(<RootLayout />);
  await waitFor(() => expect(screen.getByLabelText("Amount hidden")).toBeTruthy());
  await fireEvent.press(screen.getByText("Eye"));
  expect(await screen.findByText("+USD 12.34")).toBeTruthy();
  expect(mockValues.get("oneledger.privacy.alice")).toBe('{"hidden":false,"full":false}');
});
