import { fireEvent, render, screen } from "@testing-library/react-native";

import AppExperienceSettings from "@/app/(app)/app-experience";
import ExpressFavorites from "@/app/(app)/express-favorites";
import { resetRouterMock, router } from "@/test/router-mock";

let mockSelected: "classic" | "express" = "express";
jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("@/api/supabase", () => ({ supabase: null }));
jest.mock("@/features/auth/SessionProvider", () => ({ useSession: () => ({ session: { user: { id: "u1" } } }), useSessionUserId: () => "u1" }));
jest.mock("@/features/app-experience/ExperienceLaunch", () => ({
  useAppExperience: () => ({ featureEnabled: true, selected: mockSelected, effective: mockSelected, fallbackReason: null }),
}));

beforeEach(() => resetRouterMock());

it("opens the favourite services while Minimal is chosen", async () => {
  mockSelected = "express";
  await render(<AppExperienceSettings />);
  await fireEvent.press(screen.getByRole("link", { name: "Favourite services" }));
  expect(router.push).toHaveBeenCalledWith("/express-favorites");
});

it("leaves them out on Classic, which has no favourites", async () => {
  mockSelected = "classic";
  await render(<AppExperienceSettings />);
  expect(screen.queryByRole("link", { name: "Favourite services" })).toBeNull();
});

it("offers only services that can appear as a tile", async () => {
  await render(<ExpressFavorites />);
  expect(screen.getByRole("button", { name: /^Add Pay a merchant/ })).toBeTruthy();
  expect(screen.queryByRole("button", { name: /^Add Pay a person/ })).toBeNull();
});
