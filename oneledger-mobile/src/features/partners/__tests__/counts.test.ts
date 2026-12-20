import { CALL_LIMITS, createOfferCounter, type CountRow } from "../counts";
import { parsePartnerFeed } from "../model";

const OFFER = "11111111-1111-1111-1111-111111111111";
const OTHER = "22222222-2222-2222-2222-222222222222";

function setup(day = "2027-01-10T09:00:00Z") {
  const sent: CountRow[][] = [];
  let now = new Date(day);
  const counter = createOfferCounter(async rows => { sent.push(rows); }, () => now);
  return { counter, sent, setNow: (iso: string) => { now = new Date(iso); } };
}

describe("anonymous offer counts", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("counts nothing until the owner switches counting on", async () => {
    const { counter, sent } = setup();
    counter.view(OFFER, "home");
    counter.open(OFFER, "home");
    await counter.flush();
    expect(sent).toEqual([]);
  });

  it("sends only plain numbers per offer and place", async () => {
    const { counter, sent } = setup();
    counter.setEnabled(true);
    counter.view(OFFER, "home");
    counter.open(OFFER, "home");
    counter.visit(OFFER);
    counter.view(OTHER, "plan");
    await counter.flush();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toEqual([
      { offer: OFFER, placement: "home", views: 1, opens: 1, visits: 1 },
      { offer: OTHER, placement: "plan", views: 1, opens: 0, visits: 0 },
    ]);
    for (const row of sent[0]) expect(Object.keys(row).sort()).toEqual(["offer", "opens", "placement", "views", "visits"]);
  });

  it("counts a view once per offer and place per day, so a carousel coming round is not a new view", async () => {
    const { counter, sent, setNow } = setup();
    counter.setEnabled(true);
    counter.view(OFFER, "home");
    counter.view(OFFER, "home");
    counter.view(OFFER, "transactions");
    await counter.flush();
    expect(sent[0].map(r => [r.placement, r.views])).toEqual([["home", 1], ["transactions", 1]]);
    counter.view(OFFER, "home");
    await counter.flush();
    expect(sent).toHaveLength(1);
    setNow("2027-01-11T09:00:00Z");
    counter.view(OFFER, "home");
    await counter.flush();
    expect(sent[1]).toEqual([{ offer: OFFER, placement: "home", views: 1, opens: 0, visits: 0 }]);
  });

  it("credits a tap-through to the place the offer was opened from", async () => {
    const { counter, sent } = setup();
    counter.setEnabled(true);
    counter.open(OFFER, "pay-merchant");
    counter.visit(OFFER);
    counter.visit(OTHER);
    await counter.flush();
    expect(sent[0]).toContainEqual({ offer: OFFER, placement: "pay-merchant", views: 0, opens: 1, visits: 1 });
    expect(sent[0]).toContainEqual({ offer: OTHER, placement: "offers", views: 0, opens: 0, visits: 1 });
  });

  it("never counts design-preview examples", async () => {
    const { counter, sent } = setup();
    counter.setEnabled(true);
    counter.view("example-telco", "home");
    counter.open("example-telco", "home");
    await counter.flush();
    expect(sent).toEqual([]);
  });

  it("keeps each call inside the database limits", async () => {
    const { counter, sent } = setup();
    counter.setEnabled(true);
    for (let i = 0; i < 9; i++) counter.open(OFFER, "home");
    await counter.flush();
    expect(sent[0][0].opens).toBe(CALL_LIMITS.opens);
  });

  it("sends on its own after a short wait", async () => {
    const { counter, sent } = setup();
    counter.setEnabled(true);
    counter.open(OFFER, "home");
    await jest.advanceTimersByTimeAsync(20_000);
    expect(sent).toHaveLength(1);
  });

  it("drops anything unsent when counting is switched off", async () => {
    const { counter, sent } = setup();
    counter.setEnabled(true);
    counter.open(OFFER, "home");
    counter.setEnabled(false);
    await jest.advanceTimersByTimeAsync(20_000);
    await counter.flush();
    expect(sent).toEqual([]);
    expect(counter.pendingRows()).toEqual([]);
  });

  it("a failed send is not retried or kept", async () => {
    const counter = createOfferCounter(async () => { throw new Error("offline"); });
    counter.setEnabled(true);
    counter.open(OFFER, "home");
    await expect(counter.flush()).resolves.toBeUndefined();
    expect(counter.pendingRows()).toEqual([]);
  });
});

describe("feed measure flag", () => {
  it("is read from the feed and off unless it is exactly true", () => {
    expect(parsePartnerFeed({ enabled: true, measure: true, placements: [], offers: [] }).measure).toBe(true);
    expect(parsePartnerFeed({ enabled: true, measure: "yes", placements: [], offers: [] }).measure).toBe(false);
    expect(parsePartnerFeed({ enabled: true, placements: [], offers: [] }).measure).toBe(false);
    expect(parsePartnerFeed({ enabled: false, measure: true }).measure).toBe(false);
  });
});
