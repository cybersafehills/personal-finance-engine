import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Button, MoneyAmount } from "@/components/ds";
import { usePrivacy } from "./PrivacyProvider";
import { SessionPrivacyProvider } from "./SessionPrivacyProvider";

let mockUserId: string | null = "alice";
const mockValues = new Map<string, string>();
jest.mock("@/features/auth/SessionProvider", () => ({
  useSession: () => ({ session: mockUserId ? { user: { id: mockUserId } } : null }),
}));
jest.mock("@/lib/device-store", () => ({ deviceStore: {
  get: async (key: string) => mockValues.get(key) ?? null,
  set: async (key: string, value: string) => { mockValues.set(key, value); },
} }));

function Probe() {
  const privacy = usePrivacy();
  return <><MoneyAmount amountRwf={1234} currency="USD" />
    <Button label="Full privacy" onPress={() => privacy.setFullPrivacy(true)} /></>;
}

beforeEach(() => { mockUserId = "alice"; mockValues.clear(); });

it("restores the signed-in person's saved privacy after remount and isolates another account", async () => {
  const first = await render(<SessionPrivacyProvider><Probe /></SessionPrivacyProvider>);
  expect(await screen.findByText("+USD 12.34")).toBeTruthy();
  await fireEvent.press(screen.getByText("Full privacy"));
  await waitFor(() => expect(mockValues.get("oneledger.privacy.alice")).toContain('"full":true'));
  await first.unmount();

  const second = await render(<SessionPrivacyProvider><Probe /></SessionPrivacyProvider>);
  await waitFor(() => expect(screen.getByLabelText("Amount hidden")).toBeTruthy());
  expect(screen.queryByText("+USD 12.34")).toBeNull();

  mockUserId = "bob";
  await second.rerender(<SessionPrivacyProvider><Probe /></SessionPrivacyProvider>);
  expect(await screen.findByText("+USD 12.34")).toBeTruthy();
  expect(mockValues.has("oneledger.privacy.bob")).toBe(false);

  mockUserId = "alice";
  await second.rerender(<SessionPrivacyProvider><Probe /></SessionPrivacyProvider>);
  await waitFor(() => expect(screen.getByLabelText("Amount hidden")).toBeTruthy());
});
