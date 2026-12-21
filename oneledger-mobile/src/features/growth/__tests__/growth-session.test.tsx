import { render, waitFor } from "@testing-library/react-native";

import { GrowthSession } from "../GrowthSession";

const mockSession = { current: { session: { user: { id: "account-a" } }, mfaRequired: false } as { session: { user: { id: string } } | null; mfaRequired: boolean } };
const mockLoad = jest.fn(async () => null);
jest.mock("@/features/auth/SessionProvider", () => ({ useSession: () => mockSession.current }));
jest.mock("../profile", () => ({ loadGrowthProfile: () => mockLoad() }));
jest.mock("../telemetry", () => ({ connectGrowthTelemetry: async () => () => {}, disconnectGrowthTelemetry: () => {} }));
jest.mock("../analytics", () => ({ trackGrowth: jest.fn() }));

beforeEach(() => mockLoad.mockClear());

describe("GrowthSession", () => {
  it("reads nothing while a second factor is still owed", async () => {
    mockSession.current = { session: { user: { id: "account-a" } }, mfaRequired: true };
    await render(<GrowthSession />);
    expect(mockLoad).not.toHaveBeenCalled();
  });

  it("reads nothing when signed out", async () => {
    mockSession.current = { session: null, mfaRequired: false };
    await render(<GrowthSession />);
    expect(mockLoad).not.toHaveBeenCalled();
  });

  it("starts once the session is fully verified", async () => {
    mockSession.current = { session: { user: { id: "account-a" } }, mfaRequired: false };
    await render(<GrowthSession />);
    await waitFor(() => expect(mockLoad).toHaveBeenCalledTimes(1));
  });
});
