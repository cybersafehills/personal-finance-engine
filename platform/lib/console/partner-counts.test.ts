import test from "node:test";
import assert from "node:assert/strict";
import { fillDays, partnerSummary, placesForPartner, periodFrom, rate, surfaceName, type OfferStats } from "./partner-counts.ts";

test("rate shows a dash when nothing was shown", () => {
  assert.equal(rate(3, 0), "—");
  assert.equal(rate(0, 0), "—");
  assert.equal(rate(-1, 10), "—");
});

test("rate keeps one decimal below 10% and rounds above", () => {
  assert.equal(rate(1, 40), "2.5%");
  assert.equal(rate(1, 3), "33%");
  assert.equal(rate(10, 10), "100%");
});

test("fillDays covers every day oldest first, with zeros where nothing was reported", () => {
  const days = fillDays("2027-01-30", 4, [{ day: "2027-01-31", views: 5, opens: 1, visits: 0 }]);
  assert.deepEqual(days.map((d) => d.day), ["2027-01-30", "2027-01-31", "2027-02-01", "2027-02-02"]);
  assert.deepEqual(days.map((d) => d.views), [0, 5, 0, 0]);
  assert.deepEqual(fillDays("not a date", 3, []), []);
});

test("periodFrom only accepts the offered periods", () => {
  assert.equal(periodFrom("7"), 7);
  assert.equal(periodFrom("90"), 90);
  assert.equal(periodFrom("365"), 30);
  assert.equal(periodFrom(undefined), 30);
});

test("surface names cover every placement and the Offers list", () => {
  assert.equal(surfaceName("pay-merchant"), "Pay a merchant");
  assert.equal(surfaceName("offers"), "Offers & partners list");
  assert.equal(surfaceName("unknown"), "unknown");
});

test("the partner summary states the totals, rates and that it is anonymous", () => {
  const s: OfferStats = {
    days: 30, from: "2027-01-01", measurement_enabled: true,
    totals: { views: 200, opens: 20, visits: 5 },
    all_time: { views: 200, opens: 20, visits: 5, first_day: "2027-01-02", last_day: "2027-01-30" },
    by_placement: [{ placement: "home", views: 150, opens: 15, visits: 4 }, { placement: "plan", views: 3, opens: 1, visits: 1 }, { placement: "offers", views: 2, opens: 0, visits: 0 }],
    by_day: [],
  };
  const text = partnerSummary({ title: "Faster data", advertiser: "Acme" }, s);
  assert.match(text, /Shown 200 · Opened 20 \(10%\) · Tapped through to you 5 \(2\.5% of views\)/);
  assert.match(text, /Home: shown 150/);
  assert.match(text, /anonymous/);
  assert.match(text, /Other places: shown 5, opened 1, tapped through 1/);
  assert.doesNotMatch(text, /Plan:/);
});

test("places with enough views are kept as they are", () => {
  assert.deepEqual(placesForPartner([{ placement: "home", views: 10, opens: 0, visits: 0 }]), [{ placement: "home", views: 10, opens: 0, visits: 0 }]);
  assert.deepEqual(placesForPartner([]), []);
});
