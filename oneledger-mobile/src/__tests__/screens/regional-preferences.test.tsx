import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import RegionalPreferences, { RegionEditor } from "@/app/(app)/regional-preferences";
import { payBelongs } from "@/components/shell/NavigationChrome";
import { DEFAULT_AVATAR, type Profile } from "@/features/profile/model";
import { resetLocaleForTests } from "@/i18n/store";

const mockRpc = jest.fn();
const mockUpdate = jest.fn();
const mockEq = jest.fn();
const mockRefresh = jest.fn();
let mockProfile: unknown = null;
jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("@/features/profile/ProfileProvider", () => ({ useProfile: () => mockProfile }));
jest.mock("@/api/supabase", () => ({ supabase: {
  rpc: (...a: unknown[]) => mockRpc(...a),
  from: (table: string) => ({ update: (patch: unknown) => ({ eq: (...w: unknown[]) => { mockEq(...w); return { select: () => mockUpdate(table, patch) }; } }) }),
} }));

const profile: Profile = { id: "own-user", firstName: "Yves", lastName: "N", name: "Yves N", email: "test@example.com", country: "RW", currency: "RWF", timezone: "Africa/Kigali", locale: "en", avatar: DEFAULT_AVATAR, photoUrl: null };
const row = (name: string) => screen.getByRole("button", { name });
const choose = async (field: string, choice: string) => {
  await fireEvent.press(row(field));
  await fireEvent.press(screen.getByRole("radio", { name: choice }));
};
const save = () => fireEvent.press(screen.getByRole("button", { name: "Save preferences" }));

afterEach(() => resetLocaleForTests());

beforeEach(() => {
  jest.clearAllMocks();
  mockRpc.mockResolvedValue({ error: null });
  mockUpdate.mockResolvedValue({ data: [{ id: "own-user" }], error: null });
  mockRefresh.mockResolvedValue(undefined);
  mockProfile = null;
});

it("shows what is saved, with nothing to save yet", async () => {
  await render(<RegionEditor profile={profile} refresh={mockRefresh} />);
  expect(screen.getByText("Rwanda")).toBeTruthy();
  expect(screen.getByText("Kigali (Rwanda)")).toBeTruthy();
  expect(screen.queryByRole("radio")).toBeNull();
  expect(screen.queryByRole("button", { name: "Save preferences" })).toBeNull();
});

it("saves currency, time zone and language together, and only when asked", async () => {
  await render(<RegionEditor profile={profile} refresh={mockRefresh} />);
  await choose("Main currency", "KES");
  await choose("Time zone", "Nairobi (East Africa)");
  await choose("Language", "Français");
  expect(mockRpc).not.toHaveBeenCalled();
  await save();
  await waitFor(() => expect(mockRpc).toHaveBeenCalledWith("save_onboarding_preferences", { p_preferred_currency: "KES", p_timezone: "Africa/Nairobi", p_locale: "fr" }));
  expect(mockUpdate).not.toHaveBeenCalled();
  // French applies at once, so the page (and its success line) is already in French.
  expect(await screen.findByText("Préférences régionales enregistrées.")).toBeTruthy();
  expect(mockRefresh).toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: "Enregistrer les préférences" })).toBeNull();
});

it("changes only the country on the person's own profile, leaving currency and name alone", async () => {
  await render(<RegionEditor profile={profile} refresh={mockRefresh} />);
  await choose("Country", "Kenya");
  expect(screen.getByText("RWF")).toBeTruthy();
  await save();
  await waitFor(() => expect(mockUpdate).toHaveBeenCalledWith("profiles", { country_code: "KE" }));
  expect(mockEq).toHaveBeenCalledWith("id", "own-user");
  expect(mockRpc).not.toHaveBeenCalled();
});

it("keeps the choices after a failed save, so trying again finishes it", async () => {
  mockRpc.mockResolvedValueOnce({ error: { message: "Network request failed" } });
  await render(<RegionEditor profile={profile} refresh={mockRefresh} />);
  await choose("Main currency", "USD");
  await save();
  expect(await screen.findByText(/Could not save your preferences/)).toBeTruthy();
  expect(screen.getByText("USD")).toBeTruthy();
  expect(mockRefresh).not.toHaveBeenCalled();
  await save();
  expect(await screen.findByText("Regional preferences saved.")).toBeTruthy();
});

it("does not report a save that changed no row", async () => {
  mockUpdate.mockResolvedValue({ data: [], error: null });
  await render(<RegionEditor profile={profile} refresh={mockRefresh} />);
  await choose("Country", "Uganda");
  await save();
  expect(await screen.findByText(/Could not save your preferences/)).toBeTruthy();
});

it("keeps a saved value that is not on the list", async () => {
  await render(<RegionEditor profile={{ ...profile, timezone: "Europe/Berlin" }} refresh={mockRefresh} />);
  await fireEvent.press(row("Time zone"));
  expect(screen.getByRole("radio", { name: "Europe/Berlin" })).toBeSelected();
});

it("offers Try again when the profile can't be read", async () => {
  mockProfile = { profile: null, error: "Could not load your profile. Try again.", refresh: mockRefresh };
  await render(<RegionalPreferences />);
  await fireEvent.press(screen.getByRole("button", { name: "Try again" }));
  expect(mockRefresh).toHaveBeenCalled();
});

it("keeps Pay off the page", () => expect(payBelongs("/regional-preferences")).toBe(false));
