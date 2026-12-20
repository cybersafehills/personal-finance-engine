import assert from "node:assert/strict";
import test from "node:test";
import * as app from "../../../web/shared/referrals.ts";
import { friendlyError } from "./errors.ts";
import { PRESETS, maxFreeDays, offerTitle, qualifyText, readValues, rewardLine, toTerms, toValues, type Campaign, type Values } from "./referrals.ts";

const NOW = new Date("2026-12-16T10:00:00Z");
const base = PRESETS[0].values;
const save = (patch: Partial<Values>, started = false) => toTerms({ ...base, ...patch }, started, NOW);
const refused = (patch: Partial<Values>) => { const r = save(patch); assert.equal(r.ok, false, JSON.stringify(patch)); return r.ok ? "" : r.error; };
const terms = (patch: Partial<Values>, started = false) => { const r = save(patch, started); assert.ok(r.ok, r.ok ? "" : r.error); return r.terms; };

test("every starting point is a campaign the form accepts", () => {
  for (const p of PRESETS) assert.ok(toTerms(p.values, false, NOW).ok, p.label);
});

test("the preview says exactly what the apps say", () => {
  for (const patch of [{}, { friend_days: "30" }, { friend_days: "0" }, { referrer_days: "0", reward: "personal_plus" as const }, { headline: "Bring a friend" }, { friend_days: "1", qualify_transactions: "1", qualify_active_days: "1", qualify_within_days: "1" }]) {
    const v = { ...base, ...patch };
    const offer = app.parseOffer({ ...terms(patch), plan: v.reward, claim_window_days: 14, max_rewards: 1, reviewed: false })!;
    assert.equal(offerTitle(v), app.offerTitle(offer));
    assert.equal(qualifyText(v), app.qualifyText(offer));
  }
});

test("what cannot work is explained before it is sent", () => {
  assert.match(refused({ name: " " }), /name/);
  assert.match(refused({ referrer_days: "0", friend_days: "0" }), /at least one free day/);
  assert.match(refused({ friend_days: "400" }), /365/);
  assert.match(refused({ qualify_active_days: "10", qualify_within_days: "5" }), /time limit/);
  assert.match(refused({ max_referrals: "" }), /how many friends/);
  assert.match(refused({ max_referrals: "1e3" }), /how many friends/);
  assert.match(refused({ ends: "2026-12-15" }), /end date/);
  assert.match(refused({ ends: "2027-02-30" }), /end date/);
  assert.match(refused({ starts: "2027-02-01", ends: "2027-01-01" }), /after it starts/);
  assert.match(refused({ milestones: [{ friends: "5", days: "10" }, { friends: "3", days: "10" }] }), /fewest/);
  assert.match(refused({ milestones: [{ friends: "1", days: "10" }] }), /2 to 1,000/);
});

test("days are Kigali days, and an unused bonus row is ignored", () => {
  const t = terms({ starts: "2027-01-10", ends: "2027-01-20", milestones: [{ friends: "3", days: "30" }, { friends: "", days: "" }] });
  assert.equal(t.starts_at, "2027-01-09T22:00:00.000Z");
  assert.equal(t.ends_at, "2027-01-20T21:59:59.000Z");
  assert.deepEqual(t.milestones, [{ friends: 3, days: 30 }]);
});

test("no reward means no days, plan or bonuses, whatever was typed before", () => {
  const t = terms({ reward: "none", milestones: [{ friends: "3", days: "30" }] });
  assert.deepEqual([t.reward_mode, t.reward_plan, t.referrer_days, t.friend_days, t.milestones], ["disabled", null, 0, 0, []]);
});

test("a started campaign never sends its fixed terms", () => {
  assert.deepEqual(Object.keys(terms({}, true)).sort(), ["ends_at", "headline", "max_referrals", "max_rewards_per_referrer", "message", "name"]);
});

test("the most a campaign can give counts every place and every reachable bonus", () => {
  assert.equal(maxFreeDays({ ...base, max_referrals: "10", referrer_days: "30", friend_days: "14", milestones: [{ friends: "3", days: "20" }] }), 440 + 60);
  assert.equal(maxFreeDays({ ...base, reward: "none" }), 0);
});

test("a saved campaign opens in the form as it was, and bad input never throws", () => {
  // The database keeps the later-friend credits as referral_credits and referral_credit_days.
  const row = { ...terms({ ends: "2027-01-20" }), referral_credits: 5, referral_credit_days: 180, id: "x", launched_at: null, starts_at: "2026-12-16T10:00:00Z" } as unknown as Campaign;
  const v = toValues(row, new Date("2026-12-17T00:00:00Z"));
  assert.deepEqual(v, { ...base, ends: "2027-01-20" });
  assert.equal(rewardLine(row), "Inviter 14 days, friend 7 days of Personal Plus");
  for (const raw of ["", "null", "[]", "{\"milestones\":[null,3]}", "{\"name\":5}"]) assert.equal(toTerms(readValues(raw), false, NOW).ok, false);
});

test("campaign errors read as instructions", () => {
  for (const code of ["invalid_campaign", "invalid_milestones", "terms_locked", "campaign_ended", "campaign_already_live"]) assert.doesNotMatch(friendlyError(code), /Something went wrong/);
});

test("a credits campaign saves no days, caps each inviter at ten and previews what the apps say", () => {
  const patch = { reward: "credits" as const, milestones: [{ friends: "3", days: "30" }] };
  const t = terms(patch);
  assert.deepEqual([t.reward_mode, t.reward_plan, t.referrer_days, t.friend_days, t.milestones], ["credits", null, 0, 0, []]);
  assert.match(refused({ ...patch, max_rewards_per_referrer: "11" }), /10 friends/);
  assert.equal(save({ ...patch, max_rewards_per_referrer: "11" }, true).ok, false);
  const offer = app.parseOffer({ reward: "credits", credits: 25 })!;
  assert.equal(offerTitle({ ...base, ...patch, credits: 25 }), app.offerTitle(offer));
  assert.equal(maxFreeDays({ ...base, ...patch }), 0);
  assert.doesNotMatch(friendlyError("credits_reward_off"), /Something went wrong/);
});
