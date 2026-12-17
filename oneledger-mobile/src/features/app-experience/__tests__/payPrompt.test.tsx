import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { StyleSheet, type ViewInstance } from "react-native";

import { GuidesContext, type GuidesContextValue } from "@/features/guides/context";

import { PAY_PROMPT } from "../../../../../web/shared/app-experience";
import { loadDiscovery, resetDiscoveryForTests } from "../discovery";
import { PayPromptCard } from "../PayPromptCard";
import { loadPayPrompt, payPromptCacheKey, resetPayPromptForTests, usePayPrompt } from "../payPrompt";
import { accountKey, loadExperience, resetExperienceStoreForTests } from "../store";

jest.mock("@/features/auth/SessionProvider", () => ({ useSession: () => ({ session: { user: { id: "u1" } } }), useSessionUserId: () => "u1" }));
let mockFocused = true;
jest.mock("expo-router", () => ({ useIsFocused: () => mockFocused }));
const mockStore = new Map<string, string>();
jest.mock("@/lib/device-store", () => ({
  deviceStore: {
    get: async (k: string) => mockStore.get(k) ?? null,
    set: async (k: string, v: string) => void mockStore.set(k, v),
    remove: async (k: string) => void mockStore.delete(k),
  },
}));
// The server row for each discovery key, and every upsert / RPC sent.
const mockProfile: { app_experience: string | null } = { app_experience: null };
const mockRows = new Map<string, Record<string, unknown> | null>();
const mockUpserts: Record<string, unknown>[] = [];
const mockRpc = jest.fn(async () => ({ error: null }));
jest.mock("@/api/supabase", () => ({
  supabase: {
    rpc: (...a: unknown[]) => (mockRpc as (...x: unknown[]) => unknown)(...a),
    from: (table: string) => ({
      select: () => {
        const filters: Record<string, string> = {};
        const chain = {
          eq: (col: string, val: string) => {
            filters[col] = val;
            return chain;
          },
          single: async () => ({ data: table === "profiles" ? { ...mockProfile } : null, error: null }),
          maybeSingle: async () => ({ data: mockRows.get(filters.feature_key) ?? null, error: null }),
        };
        return chain;
      },
      upsert: async (row: Record<string, unknown>) => {
        mockUpserts.push(row);
        return { error: null };
      },
    }),
  },
}));

const DAY = 24 * 60 * 60 * 1000;
const config = { pay: true, appExperience: true };

async function setUp() {
  await loadExperience("u1");
  await loadDiscovery("u1");
  await loadPayPrompt("u1");
}

beforeEach(() => {
  mockFocused = true;
  mockStore.clear();
  mockRows.clear();
  mockProfile.app_experience = null;
  mockUpserts.length = 0;
  mockRpc.mockClear();
  resetExperienceStoreForTests();
  resetDiscoveryForTests();
  resetPayPromptForTests();
});

it("asks someone on Classic who has never seen it, and records that it was shown", async () => {
  await setUp();
  await render(<PayPromptCard config={config} />);
  expect(await screen.findByText("Want OneLedger to open on Pay?")).toBeTruthy();
  expect(screen.getByLabelText(/Classic opens on your financial dashboard/)).toBeTruthy();
  await waitFor(() => expect(mockUpserts).toContainEqual(expect.objectContaining({ feature_key: PAY_PROMPT.key, state: "presented", shown_count: 1 })));
});

it("Try it switches to Express on every device and offers Switch back", async () => {
  await setUp();
  await render(<PayPromptCard config={config} />);
  fireEvent.press(await screen.findByText("Try it"));
  expect(await screen.findByText(/OneLedger will open on Pay from now on/)).toBeTruthy();
  expect(mockRpc).toHaveBeenCalledWith("set_app_experience", { p_experience: "express" });
  await waitFor(() => expect(mockUpserts).toContainEqual(expect.objectContaining({ feature_key: PAY_PROMPT.key, state: "completed" })));

  fireEvent.press(screen.getByText("Switch back to Classic"));
  expect(await screen.findByText(/keep opening on your dashboard/)).toBeTruthy();
  expect(mockRpc).toHaveBeenLastCalledWith("set_app_experience", { p_experience: "classic" });
});

it("No thanks stops this suggestion and the other App Experience reminders", async () => {
  await setUp();
  await render(<PayPromptCard config={config} />);
  fireEvent.press(await screen.findByText("No thanks, don't suggest this again"));
  await waitFor(() => expect(screen.queryByText("Want OneLedger to open on Pay?")).toBeNull());
  await waitFor(() => {
    expect(mockUpserts).toContainEqual(expect.objectContaining({ feature_key: PAY_PROMPT.key, state: "dismissed" }));
    expect(mockUpserts).toContainEqual(expect.objectContaining({ feature_key: "app_experience", state: "dismissed" }));
  });
});

it("Close waits for next week; it is not shown again within the week", async () => {
  mockRows.set(PAY_PROMPT.key, {
    state: "deferred",
    version: 1,
    shown_count: 1,
    created_at: new Date(Date.now() - 3 * DAY).toISOString(),
    updated_at: new Date(Date.now() - 3 * DAY).toISOString(),
  });
  await setUp();
  await render(<PayPromptCard config={config} />);
  await new Promise((r) => setTimeout(r, 20));
  expect(screen.queryByText("Want OneLedger to open on Pay?")).toBeNull();
});

it("is never shown after the first month, to someone who already chose, or when the feature is off", async () => {
  mockRows.set(PAY_PROMPT.key, {
    state: "deferred",
    version: 1,
    shown_count: 2,
    created_at: new Date(Date.now() - 35 * DAY).toISOString(),
    updated_at: new Date(Date.now() - 10 * DAY).toISOString(),
  });
  await setUp();
  const view = await render(<PayPromptCard config={config} />);
  await new Promise((r) => setTimeout(r, 20));
  expect(screen.queryByText("Want OneLedger to open on Pay?")).toBeNull();
  view.unmount();

  resetPayPromptForTests();
  mockRows.clear();
  mockStore.set(accountKey("u1"), "classic");
  mockProfile.app_experience = "classic";
  resetExperienceStoreForTests();
  await setUp();
  const chose = await render(<PayPromptCard config={config} />);
  await new Promise((r) => setTimeout(r, 20));
  expect(screen.queryByText("Want OneLedger to open on Pay?")).toBeNull();
  chose.unmount();

  resetPayPromptForTests();
  mockStore.clear();
  mockProfile.app_experience = null;
  resetExperienceStoreForTests();
  await setUp();
  await render(<PayPromptCard config={{ pay: true, appExperience: false }} />);
  await new Promise((r) => setTimeout(r, 20));
  expect(screen.queryByText("Want OneLedger to open on Pay?")).toBeNull();
});

it("keeps the first showing from the server row, so the month is counted from then", async () => {
  const first = new Date(Date.now() - 20 * DAY).toISOString();
  mockRows.set(PAY_PROMPT.key, { state: "deferred", version: 1, shown_count: 2, created_at: first, updated_at: new Date(Date.now() - 9 * DAY).toISOString() });
  mockStore.set(payPromptCacheKey("u1"), JSON.stringify({ state: "deferred", version: 1, shownCount: 2, updatedAt: new Date(Date.now() - 9 * DAY).toISOString() }));
  await loadPayPrompt("u1");
  let seen: string | undefined;
  function Probe() {
    seen = usePayPrompt().record?.firstShownAt;
    return null;
  }
  await render(<Probe />);
  expect(seen).toBe(first);
});

it("steps aside for a page opened on top of Pay, and returns with Pay", async () => {
  await setUp();
  const view = await render(<PayPromptCard config={config} />);
  expect(await screen.findByText("Want OneLedger to open on Pay?")).toBeTruthy();
  mockFocused = false;
  await view.rerender(<PayPromptCard config={config} />);
  expect(screen.queryByText("Want OneLedger to open on Pay?")).toBeNull();
  mockFocused = true;
  await view.rerender(<PayPromptCard config={config} />);
  expect(screen.getByText("Want OneLedger to open on Pay?")).toBeTruthy();
});

it("sits just below the receiver box, measured when it appears", async () => {
  await setUp();
  const measureInWindow = jest.fn((done: (x: number, y: number, w: number, h: number) => void) => done(0, 170, 360, 140));
  const anchor = { current: { measureInWindow } as unknown as ViewInstance };
  await render(<PayPromptCard config={config} anchor={anchor} />);
  await screen.findByText("Want OneLedger to open on Pay?", { includeHiddenElements: true });
  const place = () => StyleSheet.flatten(screen.getByTestId("pay-prompt-place", { includeHiddenElements: true }).props.style);
  expect(measureInWindow).not.toHaveBeenCalled();
  expect(place().opacity).toBe(0);
  await fireEvent(screen.getByTestId("pay-prompt-place", { includeHiddenElements: true }), "show");
  expect(place()).toMatchObject({ top: 170 + 140 + 12, opacity: 1 });
  // Try it adds the balance line above the box, which moves the box down.
  measureInWindow.mockImplementation((done) => done(0, 194, 360, 140));
  await fireEvent(screen.getByTestId("pay-prompt-place"), "layout", { nativeEvent: { layout: { height: 90 } } });
  expect(place().top).toBe(194 + 140 + 12);
});

it("leaves a visit to Pay to a running guide, unrecorded, and asks on the next visit", async () => {
  await setUp();
  const pay = (active: boolean) => (
    <GuidesContext.Provider value={{ active } as GuidesContextValue}>
      <PayPromptCard config={config} />
    </GuidesContext.Provider>
  );
  const view = await render(pay(true));
  expect(screen.queryByText("Want OneLedger to open on Pay?")).toBeNull();
  // The guide ends while Pay is still open: the suggestion does not jump in.
  await view.rerender(pay(false));
  expect(screen.queryByText("Want OneLedger to open on Pay?")).toBeNull();
  expect(mockStore.get(payPromptCacheKey("u1"))).toBeUndefined();
  expect(mockUpserts).toHaveLength(0);
  await view.unmount();
  await render(pay(false));
  expect(await screen.findByText("Want OneLedger to open on Pay?")).toBeTruthy();
});
