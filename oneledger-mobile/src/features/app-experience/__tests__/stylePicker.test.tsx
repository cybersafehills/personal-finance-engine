import { StylePreviewPanel } from "@/features/app-experience/StyleCarousel";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import ChooseStyleScreen from "@/app/(app)/choose-style";

import { ThemeProvider } from "@/theme/ThemeProvider";

import { loadDiscovery, resetDiscoveryForTests } from "../discovery";
import { resetPromptsForTests } from "@/features/prompts/prompt-queue";

import { StylePickerGate } from "../stylePicker";
import { loadExperience, resetExperienceStoreForTests } from "../store";

jest.mock("@/features/auth/SessionProvider", () => ({ useSessionUserId: () => "u1" }));
const mockRouter = { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => true };
let mockPath = "/";
jest.mock("expo-router", () => ({ get router() { return mockRouter; }, usePathname: () => mockPath }));
let mockChrome = { appExperienceOn: true, payOn: true, configLoaded: true };
jest.mock("@/components/shell/NavigationChromeContext", () => ({ useNavigationChrome: () => mockChrome }));
const mockStore = new Map<string, string>();
jest.mock("@/lib/device-store", () => ({
  deviceStore: {
    get: async (k: string) => mockStore.get(k) ?? null,
    set: async (k: string, v: string) => void mockStore.set(k, v),
    remove: async (k: string) => void mockStore.delete(k),
  },
}));
let mockProfile: { data: { app_experience: string | null } | null; error: unknown };
let mockRow: Record<string, unknown> | null;
const mockUpsert = jest.fn(async () => ({ error: null }));
const mockRpc = jest.fn(async (): Promise<{ error: unknown }> => ({ error: null }));
jest.mock("@/api/supabase", () => ({
  supabase: {
    rpc: (...a: unknown[]) => (mockRpc as (...x: unknown[]) => unknown)(...a),
    from: () => ({
      select: () => {
        const chain = { eq: () => chain, single: async () => mockProfile, maybeSingle: async () => ({ data: mockRow, error: null }) };
        return chain;
      },
      upsert: (...a: unknown[]) => (mockUpsert as (...x: unknown[]) => unknown)(...a),
    }),
  },
}));

beforeEach(() => {
  resetDiscoveryForTests();
  resetPromptsForTests();
  resetExperienceStoreForTests();
  mockStore.clear();
  jest.clearAllMocks();
  mockPath = "/";
  mockChrome = { appExperienceOn: true, payOn: true, configLoaded: true };
  mockProfile = { data: { app_experience: null }, error: null };
  mockRow = null;
});

async function openHome() {
  await loadExperience("u1");
  await loadDiscovery("u1");
  jest.useFakeTimers();
  await render(<StylePickerGate />);
  // Long enough for its turn to come (features/prompts).
  await act(async () => { jest.advanceTimersByTime(5000); });
}
afterEach(() => jest.useRealTimers());

describe("the first-login style question", () => {
  it("opens once for someone who has never chosen", async () => {
    await openHome();
    expect(mockRouter.push).toHaveBeenCalledWith("/choose-style");
    expect(mockRouter.push).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["already chose", () => { mockProfile = { data: { app_experience: "classic" }, error: null }; }],
    ["the server has not answered", () => { mockProfile = { data: null, error: new Error("offline") }; }],
    ["styles are switched off", () => { mockChrome.appExperienceOn = false; }],
    ["Pay is unavailable", () => { mockChrome.payOn = false; }],
    ["it was answered before", () => { mockRow = { state: "completed", version: 1, shown_count: 1, updated_at: new Date().toISOString() }; }],
    ["another screen is open", () => { mockPath = "/connect"; }],
  ])("stays away when %s", async (_, arrange) => {
    arrange();
    await openHome();
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it("shows either style in light or dark without saving anything", async () => {
    await render(<ChooseStyleScreen />);
    await fireEvent.press(screen.getByText("Dark"));
    expect(screen.getByLabelText("Example of the Classic home screen, dark theme")).toBeTruthy();
    await fireEvent.press(screen.getByText("Minimal"));
    expect(screen.getByLabelText("Example of the Minimal home screen, dark theme")).toBeTruthy();
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("turns through both styles and themes, and waits while the preview is held", async () => {
    jest.useFakeTimers();
    try {
      await render(<ChooseStyleScreen />);
      const shows = (name: string) => expect(screen.getByLabelText(`Example of the ${name} theme`)).toBeTruthy();
      const wait = (ms: number) => act(async () => { jest.advanceTimersByTime(ms); });
      // Eight seconds on screen, then two while the next one takes its place.
      const turn = async () => { await wait(8000); await wait(2000); };
      shows("Classic home screen, light");
      await turn();
      shows("Minimal home screen, light");
      await turn();
      shows("Classic home screen, dark");
      await fireEvent(screen.getByTestId("style-preview"), "pressIn");
      await wait(20000);
      shows("Classic home screen, dark");
      await fireEvent(screen.getByTestId("style-preview"), "pressOut");
      await turn();
      shows("Minimal home screen, dark");
    } finally {
      jest.useRealTimers();
    }
  });

  it("keeps a tapped style while the theme still alternates", async () => {
    jest.useFakeTimers();
    try {
      await render(<ChooseStyleScreen />);
      await fireEvent.press(screen.getByRole("radio", { name: "Minimal" }));
      await act(async () => { jest.advanceTimersByTime(2000); });
      await act(async () => { jest.advanceTimersByTime(8000); });
      await act(async () => { jest.advanceTimersByTime(2000); });
      expect(screen.getByLabelText("Example of the Minimal home screen, dark theme")).toBeTruthy();
      await act(async () => { jest.advanceTimersByTime(8000); });
      await act(async () => { jest.advanceTimersByTime(2000); });
      expect(screen.getByLabelText("Example of the Minimal home screen, light theme")).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });

  // The button's name turns with the preview, so it can change just as a finger lands on it.
  it.each([
    ["the style shown before a turn, when pressed as it turns", 200, "classic"],
    ["the style on show, once it has been there a moment", 1500, "express"],
  ])("saves %s", async (_what, after, saved) => {
    await loadExperience("u1");
    jest.useFakeTimers();
    try {
      await render(<ChooseStyleScreen />);
      await act(async () => { jest.advanceTimersByTime(8000); });
      await act(async () => { jest.advanceTimersByTime(after); });
      await fireEvent.press(screen.getByText("Start with Minimal"));
      expect(mockRpc).toHaveBeenCalledWith("set_app_experience", { p_experience: saved });
    } finally {
      jest.useRealTimers();
    }
  });

  it("keeps a tapped theme too, and saves it only when they start", async () => {
    await render(<ThemeProvider><ChooseStyleScreen /></ThemeProvider>);
    await fireEvent.press(screen.getByText("Dark"));
    expect([...mockStore.values()].some((value) => value.includes("dark"))).toBe(false);
    await loadExperience("u1");
    await fireEvent.press(screen.getByRole("radio", { name: "Minimal" }));
    await fireEvent.press(screen.getByText("Start with Minimal"));
    await waitFor(() => expect([...mockStore.values()].some((value) => value.includes("dark"))).toBe(true));
  });

  it("acts out holding and tapping until each has been tried", async () => {
    await render(<ChooseStyleScreen />);
    const hint = (text: string) => screen.queryByText(text, { includeHiddenElements: true });
    expect(hint("Hold to pause")).toBeTruthy();
    await fireEvent(screen.getByTestId("style-preview"), "pressIn");
    await fireEvent(screen.getByTestId("style-preview"), "pressOut");
    expect(hint("Hold to pause")).toBeNull();
    expect(hint("Tap to choose")).toBeTruthy();
    // Tapping the style already shown is a choice too.
    await fireEvent.press(screen.getByRole("radio", { name: "Classic" }));
    expect(hint("Tap to choose")).toBeNull();
  });

  it("swipes the old phone away for two seconds while the next one comes in", async () => {
    jest.useFakeTimers();
    try {
      await render(<ChooseStyleScreen />);
      const wait = (ms: number) => act(async () => { jest.advanceTimersByTime(ms); });
      await wait(7900);
      expect(screen.queryByTestId("style-frame-leaving")).toBeNull();
      await wait(100);
      expect(screen.getByTestId("style-frame-leaving", { includeHiddenElements: true })).toBeTruthy();
      await wait(2000);
      expect(screen.queryByTestId("style-frame-leaving", { includeHiddenElements: true })).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it("shows the same preview in Appearance", async () => {
    jest.useFakeTimers();
    try {
      await render(<StylePreviewPanel start="express" />);
      expect(screen.getByLabelText("Example of the Minimal home screen, light theme")).toBeTruthy();
      await act(async () => { jest.advanceTimersByTime(8000); });
      expect(screen.getByLabelText("Example of the Classic home screen, dark theme")).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });

  it("saves the choice and does not ask again", async () => {
    await loadExperience("u1");
    await loadDiscovery("u1");
    await render(<ChooseStyleScreen />);
    await fireEvent.press(screen.getByText("Minimal"));
    expect(screen.getByTestId("style-preview-express")).toBeTruthy();
    await fireEvent.press(screen.getByText("Start with Minimal"));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    expect(mockRpc).toHaveBeenCalledWith("set_app_experience", { p_experience: "express" });
    await waitFor(() => expect(mockUpsert).toHaveBeenCalledWith(expect.objectContaining({ state: "completed" }), expect.anything()));
  });

  it("lets the person continue when saving fails, and asks again later", async () => {
    mockRpc.mockResolvedValueOnce({ error: new Error("offline") });
    await loadExperience("u1");
    await loadDiscovery("u1");
    await render(<ChooseStyleScreen />);
    await fireEvent.press(screen.getByText("Start with Classic"));
    await fireEvent.press(await screen.findByText("Continue for now"));
    expect(mockRouter.back).toHaveBeenCalled();
    expect(mockUpsert).not.toHaveBeenCalled();
  });
});
