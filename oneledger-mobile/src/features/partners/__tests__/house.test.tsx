import { fireEvent, render, screen } from "@testing-library/react-native";
import { resetRouterMock, router } from "@/test/router-mock";
import { PartnerPreviewContext } from "../context";
import { createOfferCounter } from "../counts";
import { GiveawayBanner, invitePromo } from "../house";
import { initialPartnerPreview } from "../model";
import { PartnerPlacement } from "../PartnerOfferCard";
import type { ReferralOffer, ReferralSummary } from "../../../../../web/shared/referrals";

jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));

const offer = { headline: null, message: null, plan: "household" as const, referrerDays: 30, friendDays: 14, milestones: [{ friends: 3, days: 30 }, { friends: 10, days: 90 }], qualifyTransactions: 5, qualifyActiveDays: 3, qualifyWithinDays: 30, claimWindowDays: 14, maxRewards: 10, reviewed: false, endsAt: "2027-01-31T21:59:59Z", creditsPerFriend: 0, creditValidMonths: 6, credits: 0, creditDays: null } satisfies ReferralOffer;
const summary: ReferralSummary = { available: true, campaign: "Launch", code: "K7MP2QXR", url: null, offer, canApply: false, joined: 4, waiting: 0, counted: 4, rewards: [], credits: { remaining: 0, earned: 0, nextExpiry: null }, invitation: null };

beforeEach(() => resetRouterMock());

describe("invitePromo", () => {
  it("is always there: with no campaign reward it asks people to share OneLedger", () => {
    for (const quiet of [null, { ...summary, available: false }, { ...summary, offer: null }, { ...summary, offer: { ...offer, referrerDays: 0, friendDays: 0 } }]) {
      const promo = invitePromo(quiet);
      expect(promo.id).toBe("house-invite");
      expect(promo.route).toBe("/referrals");
      expect(promo.title).toBe("Share OneLedger");
      expect(promo.title).not.toMatch(/free days/);
    }
  });
  it("says what each side gets, without claiming they get the same when they don't", () => {
    const promo = invitePromo(summary)!;
    expect(promo.id).toBe("house-invite");
    expect(promo.route).toBe("/referrals");
    expect(promo.title).toBe("Get 30 free days while your friend gets 14 free days");
    expect(promo.body).toBe("Every friend who gets going earns you 30 free days of Personal Plus. Every friend you invite gets 14 days.");
    // Capped at one friend: only the first earns the inviter days, and the words say so.
    expect(invitePromo({ ...summary, offer: { ...offer, maxRewards: 1 } })!.body).toBe("Your first friend who gets going earns you 30 free days of Personal Plus. Every friend you invite gets 14 days.");
    expect(invitePromo({ ...summary, offer: { ...offer, friendDays: 0 } })!.body).toBe("Every friend who gets going earns you 30 free days of Personal Plus.");
    // Friends past the free-days limit earn credits, and the banner says so.
    expect(invitePromo({ ...summary, offer: { ...offer, maxRewards: 1, creditsPerFriend: 5 } })!.body).toBe("Your first friend who gets going earns you 30 free days of Personal Plus. Every friend you invite gets 14 days. Every friend after your first earns you 5 credits.");
  });
});

describe("OneLedger's own promotion in a placement", () => {
  it("shows even with partner delivery off, is labelled as OneLedger's, and opens Invite friends", async () => {
    await render(<PartnerPlacement id="more" house={invitePromo(summary)}/>);
    const banner = screen.getByTestId("house-banner-house-invite");
    expect(screen.getByText("From OneLedger · Invite & earn")).toBeTruthy();
    expect(screen.queryByText(/Sponsored/)).toBeNull();
    await fireEvent.press(banner);
    expect(router.push).toHaveBeenCalledWith("/referrals");
  });
  it("shows nothing when there is neither an offer nor a promotion", async () => {
    await render(<PartnerPlacement id="more"/>);
    expect(screen.queryByTestId("partner-more-placement")).toBeNull();
  });
  it("is hidden when the platform switches the placement off", async () => {
    const state = initialPartnerPreview();
    const off = { ...state, enabled: true, placements: { ...state.placements, more: { ...state.placements.more, enabled: false } } };
    const noop = () => {};
    await render(<PartnerPreviewContext.Provider value={{ state: off, today: "2026-12-20", mode: "live", catalog: [], start: noop, stop: noop, reset: noop, update: noop, dismissHome: noop, hideBrand: noop, unhideBrand: noop, activeOffer: null, openOffer: noop, closeOffer: noop }}>
      <PartnerPlacement id="more" house={invitePromo(summary)}/>
    </PartnerPreviewContext.Provider>);
    expect(screen.queryByTestId("house-banner-house-invite")).toBeNull();
  });
  it("draws as a slim strip where the placement uses the bar format", async () => {
    const state = initialPartnerPreview();
    const bar = { ...state, placements: { ...state.placements, more: { ...state.placements.more, format: "bar" as const } } };
    const noop = () => {};
    await render(<PartnerPreviewContext.Provider value={{ state: bar, today: "2026-12-20", mode: "off", catalog: [], start: noop, stop: noop, reset: noop, update: noop, dismissHome: noop, hideBrand: noop, unhideBrand: noop, activeOffer: null, openOffer: noop, closeOffer: noop }}>
      <PartnerPlacement id="more" house={invitePromo(summary)}/>
    </PartnerPreviewContext.Provider>);
    expect(screen.getByTestId("house-bar-house-invite")).toBeTruthy();
  });
});

it("never counts OneLedger's own promotions, so a batch of partner counts is never refused", async () => {
  const send = jest.fn(async () => {});
  const counter = createOfferCounter(send, () => "2026-12-20");
  counter.setEnabled(true);
  counter.view("house-invite", "more");
  counter.open("house-invite", "more");
  counter.view("33333333-3333-3333-3333-333333333333", "more");
  await counter.flush();
  expect(send).toHaveBeenCalledWith([{ offer: "33333333-3333-3333-3333-333333333333", placement: "more", views: 1, opens: 0, visits: 0 }]);
  counter.setEnabled(false);
});

describe("GiveawayBanner", () => {
  it("lays out what everyone gets, the next bonus and the end date", async () => {
    await render(<GiveawayBanner summary={summary}/>);
    expect(screen.getByText("Giveaway · ends 31 January")).toBeTruthy();
    expect(screen.getByText("14 days")).toBeTruthy();
    expect(screen.getByText("free for your friend")).toBeTruthy();
    expect(screen.getByText("30 days")).toBeTruthy();
    // Four friends counted already, so the next bonus is the one for ten.
    expect(screen.getByText("+90 days")).toBeTruthy();
    expect(screen.getByText("bonus for 10 friends")).toBeTruthy();
  });
  it("is not shown when no campaign with a reward is running", async () => {
    await render(<GiveawayBanner summary={{ ...summary, offer: null }}/>);
    expect(screen.queryByTestId("giveaway-banner")).toBeNull();
  });
});
