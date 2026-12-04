import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import SaveOn from "@/app/(app)/save-on";

jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));

const mockFetch = jest.fn();
const mockSave = jest.fn();
jest.mock("@/api/mobile-api", () => ({
  fetchSaveOnPrefs: () => mockFetch(),
  saveSaveOnPrefs: (p: unknown) => mockSave(p),
}));

const LEVELS = { any: "0", balanced: "100", bigger: "500" };

beforeEach(() => {
  mockFetch.mockReset();
  mockSave.mockReset();
  mockFetch.mockResolvedValue({ ok: true, preferences: { feeSavingEnabled: false, threshold: "balanced" }, levels: LEVELS });
});

const ON = { ok: true, preferences: { feeSavingEnabled: true, threshold: "balanced" }, levels: LEVELS };

describe("Save On settings", () => {
  it("keeps setup concise and opens educational details only on request", async () => {
    await render(<SaveOn />);
    expect(await screen.findByText("Keep more of what you send")).toBeTruthy();
    expect(screen.queryByText(/OneLedger never moves your money/)).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "How Save On works" }));
    expect(screen.getByText(/OneLedger never moves your money/)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Where it works" }));
    expect(screen.getByText(/Between two MTN numbers/)).toBeTruthy();
    expect(screen.getByText(/above RWF 10,000,000 has to go in parts/)).toBeTruthy();
    expect(screen.getByLabelText("Fees: 1,500 RWF as one transfer, 500 RWF as 2 parts. You keep 1,000 RWF.")).toBeTruthy();
  });

  it("names the three levels in OneLedger's own words, with the server's figures", async () => {
    mockFetch.mockResolvedValue(ON);
    await render(<SaveOn />);
    expect(await screen.findByRole("radio", { name: "Every Franc" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Worth It, Our pick" }).props.accessibilityState.checked).toBe(true);
    expect(screen.getByRole("radio", { name: "Big Wins" })).toBeTruthy();
    expect(screen.getByText("Suggest it when each extra transfer saves at least 100 RWF.")).toBeTruthy();
    expect(screen.getByText("Only suggest it when each extra transfer saves at least 500 RWF.")).toBeTruthy();
  });

  it("tucks the explanation away once Save On is on, one tap from view", async () => {
    mockFetch.mockResolvedValue(ON);
    await render(<SaveOn />);
    expect(await screen.findByText("Save On is on")).toBeTruthy();
    expect(screen.queryByText(/OneLedger never moves your money/)).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "How Save On works" }));
    expect(screen.getByText(/OneLedger never moves your money/)).toBeTruthy();
  });

  it("is off until the person turns it on, and only then asks how much to save", async () => {
    await render(<SaveOn />);
    const turnOn = await screen.findByRole("button", { name: "Turn on Save On" });
    expect(screen.queryByRole("radio")).toBeNull();

    mockSave.mockResolvedValue({ ok: true, preferences: { feeSavingEnabled: true, threshold: "balanced" } });
    await fireEvent.press(turnOn);
    await waitFor(() => expect(mockSave).toHaveBeenCalledWith({ feeSavingEnabled: true, threshold: "balanced" }));
    expect(await screen.findByRole("radio", { name: "Worth It, Our pick" })).toBeTruthy();
    expect(screen.getByText("Saved")).toBeTruthy();
  });

  it("can be turned off again", async () => {
    mockFetch.mockResolvedValue(ON);
    mockSave.mockResolvedValue({ ok: true, preferences: { feeSavingEnabled: false, threshold: "balanced" } });
    await render(<SaveOn />);
    await fireEvent(await screen.findByRole("switch", { name: "Suggest cheaper sends" }), "valueChange", false);
    await waitFor(() => expect(mockSave).toHaveBeenCalledWith({ feeSavingEnabled: false, threshold: "balanced" }));
    expect(await screen.findByRole("button", { name: "Turn on Save On" })).toBeTruthy();
  });

  it("changes the threshold", async () => {
    mockFetch.mockResolvedValue(ON);
    mockSave.mockResolvedValue({ ok: true, preferences: { feeSavingEnabled: true, threshold: "bigger" } });
    await render(<SaveOn />);
    await fireEvent.press(await screen.findByRole("radio", { name: "Big Wins" }));
    await waitFor(() => expect(mockSave).toHaveBeenCalledWith({ feeSavingEnabled: true, threshold: "bigger" }));
  });

  it("puts the old choice back and says so when saving fails", async () => {
    mockSave.mockResolvedValue({ ok: false, reason: "error", code: null, message: "Could not save your choice." });
    await render(<SaveOn />);
    await fireEvent.press(await screen.findByRole("button", { name: "Turn on Save On" }));
    expect(await screen.findByText("Could not save your choice.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Turn on Save On" })).toBeTruthy();
  });

  it("offers a retry when the choice can't be loaded", async () => {
    mockFetch.mockResolvedValue({ ok: false, reason: "error", code: null, message: "Couldn't load save on. Check your connection and try again." });
    await render(<SaveOn />);
    expect(await screen.findByText(/Check your connection/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });
});
