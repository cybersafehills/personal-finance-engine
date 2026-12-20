import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { referralPath, referralUrl } from "./links.ts";
import {
  earnedDays, invitationText, nextMilestone, offerRules, offerTitle, parseOffer, parseReferralSummary, qualifyText,
  referralCodeFrom, rewardState, rewardTitle, shareMessage, spacedCode,
} from "../../shared/referrals.ts";

const date = (iso: string) => iso.slice(0, 10);
const TERMS = {
  headline: null, message: null, plan: "household", referrer_days: 30, friend_days: 14,
  milestones: [{ friends: 3, days: 30 }, { friends: 10, days: 90 }], qualify_transactions: 5, qualify_active_days: 3,
  qualify_within_days: 30, claim_window_days: 14, max_rewards: 10, reviewed: false, ends_at: null,
};

Deno.test("referral links contain only a constrained opaque code on the configured https origin", () => {
  for (const code of ["a".repeat(32), "K7MP2QXR"]) assertEquals(referralUrl("https://oneledger.me", code), `https://oneledger.me/join/${code}`);
  const code = "K7MP2QXR";
  for (const origin of ["http://oneledger.me", "https://user:pass@oneledger.me", "https://oneledger.me/other", "https://oneledger.me?next=evil"]) assertEquals(referralUrl(origin, code), null);
  for (const invalid of ["", "a".repeat(31), "A".repeat(32), "../signup", "test@example.com", "K7MP2QX0", "K7MP2QXI"]) assertEquals(referralPath(invalid), null);
});

Deno.test("a code is found in whatever a person types or pastes", () => {
  for (const typed of ["K7MP2QXR", " k7mp 2qxr ", "k7mp-2qxr", "https://www.oneledger.me/join/K7MP2QXR", "Join me! https://oneledger.me/join/k7mp2qxr?x=1 thanks"]) {
    assertEquals(referralCodeFrom(typed), "K7MP2QXR");
  }
  assertEquals(referralCodeFrom("A".repeat(32)), "a".repeat(32));
  for (const typed of ["", "hello", "K7MP2QX0", "K7MP2QXRR", "x".repeat(401), "https://oneledger.me/join/"]) assertEquals(referralCodeFrom(typed), null);
  assertEquals(spacedCode("K7MP2QXR"), "K7MP 2QXR");
});

Deno.test("a summary from an older server reads as no offer and no rewards", () => {
  const s = parseReferralSummary({ available: true, campaign: "Beta", code: "a".repeat(32), history: [] }, null);
  assertEquals([s.available, s.offer, s.rewards.length, s.invitation, s.canApply], [true, null, 0, null, false]);
});

Deno.test("malformed parts of a summary are dropped, not shown", () => {
  const s = parseReferralSummary({
    available: "yes", code: "nope", offer: { plan: "business" }, joined: -1, counted: 1.5,
    rewards: [null, { id: "1", kind: "referrer", plan: "household", days: 30, status: "running", earned_at: "nope" }], invitation: { status: "odd" },
  }, null);
  assertEquals([s.available, s.code, s.offer, s.joined, s.counted, s.rewards, s.invitation], [false, null, null, 0, 0, [], null]);
});

Deno.test("the offer reads the same everywhere", () => {
  const offer = parseOffer(TERMS)!;
  assertEquals(offerTitle(offer), "Get 30 free days while your friend gets 14 free days");
  assertEquals(offerTitle({ ...offer, friendDays: 30 }), "Get 30 free days, and so does your friend");
  assertEquals(offerTitle({ ...offer, friendDays: 0 }), "Get 30 free days per friend");
  assertEquals(offerTitle({ ...offer, referrerDays: 0, plan: "personal_plus" }), "Your friends get 14 free days");
  assertEquals(offerTitle({ ...offer, headline: "Bring a friend" }), "Bring a friend");
  assertEquals(qualifyText(offer), "record 5 transactions on 3 different days within 30 days of joining");
  assertEquals(qualifyText({ ...offer, qualifyTransactions: 1, qualifyActiveDays: 1, qualifyWithinDays: 1 }), "record 1 transaction within 1 day of joining");
  assertEquals(nextMilestone(offer, 3), { friends: 10, days: 90 });
  assertEquals(nextMilestone(offer, 10), null);
  const rules = offerRules({ ...offer, endsAt: "2027-03-01T00:00:00Z", reviewed: true }, date).join(" ");
  for (const part of ["within 14 days of confirming", "up to 10 friends", "ends on 2027-03-01", "checks each one", "cannot be exchanged for money"]) assertStringIncludes(rules, part);
  const credited = offerRules({ ...offer, maxRewards: 1, creditsPerFriend: 5, creditValidMonths: 6 }, date).join(" ");
  for (const part of ["free days for your first friend", "each friend who counts earns you 5 credits", "Credits last 6 months", "fake or duplicate accounts"]) assertStringIncludes(credited, part);
});

Deno.test("rewards and the friend's own progress are described by their state", () => {
  const base = { id: "1", kind: "milestone", milestone_friends: 3, plan: "household", days: 30, earned_at: "2026-12-01T00:00:00Z", starts_at: "2026-12-01T00:00:00Z", ends_at: "2026-12-31T00:00:00Z" };
  const { rewards } = parseReferralSummary({ rewards: ["running", "scheduled", "saved", "used", "revoked"].map((status) => ({ ...base, status })) }, null);
  assertEquals(rewards.map((r) => rewardState(r, date)), ["Running until 2026-12-31", "Starts 2026-12-01", "Saved until your current plan ends", "Used, ended 2026-12-31", "Taken back after a check"]);
  assertEquals(rewardTitle(rewards[0]), "30 days of Personal Plus, bonus for 3 friends");
  assertEquals(earnedDays(rewards), 120);
  const { invitation } = parseReferralSummary({ invitation: { status: "attributed", rewards: true, plan: "household", days: 14 } }, null);
  assertEquals(invitationText(invitation!).title, "14 days of Personal Plus waiting for you");
  assertEquals(invitationText({ ...invitation!, rewards: false }).title, "Your invitation is recorded");
});

Deno.test("the shared message carries the gift, the code and the link, and nothing personal", () => {
  const text = shareMessage({ offer: parseOffer(TERMS), code: "K7MP2QXR", url: "https://oneledger.me/join/K7MP2QXR" });
  for (const part of ["14 free days of Personal Plus", "K7MP2QXR", "https://oneledger.me/join/K7MP2QXR"]) assertStringIncludes(text, part);
  assert(!shareMessage({ offer: null, code: "a".repeat(32), url: null }).includes("free"));
});

Deno.test("a credits offer is worded in English and French, with no free days", () => {
  const offer = parseOffer({ ...TERMS, plan: undefined, reward: "credits", credits: 25, credit_days: 180 })!;
  assertEquals([offer.plan, offer.credits, offer.creditDays], [null, 25, 180]);
  assertEquals(offerTitle(offer), "Get 25 OneLedger Credits per friend");
  assertEquals(offerTitle(offer, "fr"), "Recevez 25 crédits OneLedger par ami");
  const summary = { offer, code: "K7MP2QXR", url: null };
  assertEquals(shareMessage(summary), "Join me on OneLedger, the simple way to see all your money in one place. My code is K7MP2QXR.");
  assertStringIncludes(shareMessage(summary, "fr"), "Mon code est K7MP2QXR.");
  for (const [lang, needle] of [["en", "25 OneLedger Credits"], ["fr", "25 crédits OneLedger"]] as const) {
    const rules = offerRules(offer, date, lang).join(" ");
    assertStringIncludes(rules, needle);
    assert(!/VIP|Free days/.test(rules));
  }
});
