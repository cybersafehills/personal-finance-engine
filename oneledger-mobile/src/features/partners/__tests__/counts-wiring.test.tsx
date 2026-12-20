import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Linking } from "react-native";
import { PartnerPreviewProvider } from "../PartnerPreviewProvider";
import { PartnerHomePlacement } from "../PartnerOfferCard";
import { offerCounts } from "../offer-counts";
import { initialPlacements } from "../model";

const mockRpc = jest.fn(async (..._args: unknown[]) => ({ data: 1, error: null }));
jest.mock("@/api/supabase", () => ({ supabase: { rpc: (...args: unknown[]) => mockRpc(...args) } }));
jest.mock("../feed", () => ({ fetchPartnerFeed: jest.fn() }));
jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("@/features/auth/SessionProvider", () => ({ useSession: () => ({ session: { user: { id: "user-1" } } }) }));

const OFFER = { id: "33333333-3333-3333-3333-333333333333", brandId: "b1", brand: "Acme", category: "Learning", title: "Build a skill", benefit: "Intro course", eligibility: "Adults", terms: "Terms apply to this offer", destination: "https://example.com/x", endsOn: "2099-12-31", country: "Rwanda", language: "English", homeFeatured: true };
const feedWith = (measure: boolean) => ({ enabled: true, measure, placements: initialPlacements(), offers: [OFFER] });

beforeEach(() => { mockRpc.mockClear(); offerCounts.setEnabled(false); });

it("sends anonymous totals for a shown, opened and followed offer when the owner has counting on", async () => {
  (jest.requireMock("../feed") as { fetchPartnerFeed: jest.Mock }).fetchPartnerFeed.mockResolvedValue(feedWith(true));
  jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
  await render(<PartnerPreviewProvider><PartnerHomePlacement ready/></PartnerPreviewProvider>);
  expect(await screen.findByText("Build a skill")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("partner-wide"));
  await fireEvent.press(await screen.findByRole("button", { name: "Visit Acme" }));
  await act(async () => { await offerCounts.flush(); });
  const calls = mockRpc.mock.calls.filter(([name]) => name === "partner_count");
  expect(calls).toHaveLength(1);
  expect(calls[0][1]).toEqual({ p_counts: [{ offer: OFFER.id, placement: "home", views: 1, opens: 1, visits: 1 }] });
  expect(JSON.stringify(calls[0][1])).not.toContain("user-1");
});

it("sends nothing while counting is off, even though offers are shown and opened", async () => {
  (jest.requireMock("../feed") as { fetchPartnerFeed: jest.Mock }).fetchPartnerFeed.mockResolvedValue(feedWith(false));
  await render(<PartnerPreviewProvider><PartnerHomePlacement ready/></PartnerPreviewProvider>);
  expect(await screen.findByText("Build a skill")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("partner-wide"));
  await act(async () => { await offerCounts.flush(); });
  expect(mockRpc.mock.calls.filter(([name]) => name === "partner_count")).toHaveLength(0);
});
