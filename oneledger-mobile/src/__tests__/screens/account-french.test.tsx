import { render, screen } from "@testing-library/react-native";

import Settings from "@/app/(app)/settings";
import Integrations from "@/app/(app)/integrations";
import { resetLocaleForTests, setLocale } from "@/i18n";
import { resetRouterMock } from "@/test/router-mock";
import { createManualTransaction } from "@/features/manual/actions";

// The account screens in French: their own words, not the English ones.
jest.mock("@/features/plan/visibility", () => ({ plansVisible: () => true }));
jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("@/features/ios-shortcuts/IosStatusCard", () => ({ useTrackingDevice: () => ({ data: { device: null, finished: false, delivery: null, now: Date.now() }, error: null, loading: false }) }));
jest.mock("expo-linking", () => ({ openURL: jest.fn() }));
jest.mock("@/lib/config", () => ({ config: { apiBaseUrl: "https://www.example.test" } }));
jest.mock("@/features/lock/LockProvider", () => ({ useLock: () => ({ loading: false, available: true, enabled: false }) }));
jest.mock("@/features/auth/SessionProvider", () => ({ useSessionUserId: () => "u1", useSession: () => ({ session: { user: { id: "u1", email: "me@example.com" } }, signOut: jest.fn() }) }));
const mockSpace = { spaces: [], activeId: "s1", active: { id: "s1", name: "Personal", kind: "personal" } };
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => mockSpace }));
const mockLoad = jest.fn();
jest.mock("@/features/integrations/queries", () => ({ loadIntegrations: (id: string) => mockLoad(id) }));
jest.mock("@/features/tracking/TrackingConsole", () => ({ ...jest.requireActual("@/features/tracking/TrackingConsole"), TrackingConsole: () => null }));
jest.mock("@/api/supabase", () => ({ supabase: null }));

beforeEach(() => {
  resetRouterMock();
  setLocale("fr", { persist: false });
});
afterEach(() => resetLocaleForTests());

it("shows Settings in French", async () => {
  await render(<Settings />);
  expect(screen.getByRole("button", { name: "Se déconnecter" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Découvrir les formules" })).toBeTruthy();
  expect(screen.queryByText("Sign out")).toBeNull();
});

it("shows Integrations in French, counting one account in the singular", async () => {
  mockLoad.mockResolvedValue({ enabled: true, flags: { integrations: true, statements: true }, accounts: [{ id: "a", name: "Sample MoMo", provider: "mtn_momo", currency: "RWF", isMain: true, archived: false }] });
  await render(<Integrations />);
  await screen.findByText("Sample MoMo");
  expect(screen.getByText("1 compte financier actif")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Importer un relevé" })).toBeTruthy();
  expect(screen.queryByText("Import a statement")).toBeNull();
});

it("explains a manual entry failure in French", async () => {
  await expect(createManualTransaction({} as never, { opId: "op", transactionId: "tx" })).rejects.toThrow("Cette version n'est pas encore connectée à OneLedger.");
});
