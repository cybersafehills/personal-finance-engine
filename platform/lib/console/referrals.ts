// Referral campaigns: labels, the form's rules and the wording preview. The database
// (20270317000000) makes every decision again; this saves staff a round trip.
//
// offerTitle and qualifyText repeat web/shared/referrals.ts, which this app cannot import when it
// is deployed on its own. referrals.test.ts fails if the two drift apart.
import type { Tone } from "../../components/ui/primitives";

export type CampaignState = "draft" | "scheduled" | "live" | "paused" | "ended";
export type ReferralStatus = "attributed" | "review" | "qualified" | "rejected" | "revoked" | "expired";
export type Milestone = { friends: number; days: number };
export type CampaignStats = {
  sharers: number; inviters: number; joined: number; waiting: number; review: number; qualified: number;
  expired: number; refused: number; rewards: number; days: number; days_saved: number; credits?: number;
};
export type Campaign = {
  id: string; name: string; headline: string | null; message: string | null; state: CampaignState; stats: CampaignStats;
  reward_mode: "disabled" | "premium_days" | "credits"; referral_credits?: number | null; reward_plan: "personal_plus" | "household" | null;
  referrer_days: number; friend_days: number; milestones: Milestone[];
  qualify_transactions: number; qualify_active_days: number; qualify_within_days: number; claim_window_days: number;
  max_rewards_per_referrer: number; max_referrals: number; review_mode: "automatic" | "manual";
  /** Credits for each friend past the free-days limit (premium_days), and how long they last, in days. */
  referral_credit_days?: number | null;
  starts_at: string; ends_at: string | null; launched_at: string | null; ended_at: string | null; created_at: string;
};
export type Referral = {
  id: string; referrer_id: string; invitee_id: string; status: ReferralStatus; reward_status: string;
  review_reason: "manual" | "many_joins" | null; staff_note: string | null; created_at: string; qualified_at: string | null;
  transactions: number; active_days: number; same_day_joins: number;
};
export type CampaignDetail = {
  campaign: Campaign; daily: { day: string; joined: number; qualified: number }[];
  top: { user_id: string; joined: number; qualified: number; days: number }[]; referrals: Referral[];
};

export const STATES: Record<CampaignState, { label: string; tone: Tone }> = {
  draft: { label: "Draft", tone: "neutral" }, scheduled: { label: "Scheduled", tone: "info" }, live: { label: "Live", tone: "positive" },
  paused: { label: "Paused", tone: "attention" }, ended: { label: "Ended", tone: "neutral" },
};
export const STATUSES: Record<ReferralStatus, { label: string; tone: Tone }> = {
  attributed: { label: "Getting started", tone: "info" }, review: { label: "Needs review", tone: "attention" }, qualified: { label: "Counted", tone: "positive" },
  expired: { label: "Ran out of time", tone: "neutral" }, rejected: { label: "Refused", tone: "danger" }, revoked: { label: "Taken back", tone: "danger" },
};
export const isStatus = (v: unknown): v is ReferralStatus => typeof v === "string" && Object.hasOwn(STATUSES, v);

/** What the form holds. Everything is text, so a half-typed number is never lost. */
export type Values = {
  name: string; headline: string; message: string; reward: "none" | "personal_plus" | "household" | "credits"; credits?: number | null;
  referrer_days: string; friend_days: string; milestones: { friends: string; days: string }[];
  qualify_transactions: string; qualify_active_days: string; qualify_within_days: string; claim_window_days: string;
  max_rewards_per_referrer: string; max_referrals: string; review_mode: "automatic" | "manual"; starts: string; ends: string;
  credits_per_friend: string; credit_valid_months: string;
};

const BASE: Values = {
  name: "", headline: "", message: "", reward: "household", referrer_days: "14", friend_days: "7", milestones: [],
  qualify_transactions: "5", qualify_active_days: "3", qualify_within_days: "30", claim_window_days: "14",
  max_rewards_per_referrer: "1", max_referrals: "1000", review_mode: "automatic", starts: "", ends: "",
  credits_per_friend: "5", credit_valid_months: "6",
};
/** Starting points, not recommendations of cost: every number stays editable until the campaign starts. */
export const PRESETS: { key: string; label: string; hint: string; values: Values }[] = [
  { key: "both", label: "Both win", hint: "Two weeks for the inviter's first friend, then 5 credits for each friend after; one week for every friend", values: { ...BASE, name: "Give and get" } },
  { key: "careful", label: "Careful start", hint: "Small, and staff check every friend", values: { ...BASE, name: "Pilot", referrer_days: "7", friend_days: "7", max_referrals: "100", review_mode: "manual" } },
  { key: "thanks", label: "No reward", hint: "Only records who invited whom", values: { ...BASE, name: "Invitations", reward: "none" } },
];

/** A timestamp as the day it falls on in Kigali (UTC+2, no daylight saving). */
export const kigaliDay = (iso: string): string => new Date(Date.parse(iso) + 2 * 3600_000).toISOString().slice(0, 10);

export function toValues(c: Campaign, now = new Date()): Values {
  return {
    name: c.name, headline: c.headline ?? "", message: c.message ?? "", reward: c.reward_mode === "disabled" ? "none" : c.reward_mode === "credits" ? "credits" : c.reward_plan ?? "household",
    ...(c.reward_mode === "credits" && c.referral_credits ? { credits: c.referral_credits } : {}),
    referrer_days: String(c.referrer_days), friend_days: String(c.friend_days),
    milestones: c.milestones.map((m) => ({ friends: String(m.friends), days: String(m.days) })),
    qualify_transactions: String(c.qualify_transactions), qualify_active_days: String(c.qualify_active_days),
    qualify_within_days: String(c.qualify_within_days), claim_window_days: String(c.claim_window_days),
    max_rewards_per_referrer: String(c.max_rewards_per_referrer), max_referrals: String(c.max_referrals), review_mode: c.review_mode,
    starts: Date.parse(c.starts_at) > now.getTime() ? kigaliDay(c.starts_at) : "", ends: c.ends_at ? kigaliDay(c.ends_at) : "",
    credits_per_friend: String(c.reward_mode === "premium_days" ? c.referral_credits ?? 0 : 0),
    credit_valid_months: String(c.referral_credit_days ? Math.max(1, Math.round(c.referral_credit_days / 30)) : 6),
  };
}

const whole = (v: string, min: number, max: number): number | null => {
  if (!/^\d{1,7}$/.test(v.trim())) return null;
  const n = Number(v);
  return n >= min && n <= max ? n : null;
};
const day = (v: string, end: boolean): string | null => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const midnight = new Date(`${v}T00:00:00Z`);
  if (Number.isNaN(midnight.getTime()) || midnight.toISOString().slice(0, 10) !== v) return null;
  return new Date(`${v}T${end ? "23:59:59" : "00:00:00"}+02:00`).toISOString();
};

export type Terms = Record<string, unknown>;
/**
 * The terms to save, or what to fix. A started campaign sends only what may still change: its
 * wording, its end date and its limits.
 */
export function toTerms(v: Values, started: boolean, now = new Date()): { ok: true; terms: Terms } | { ok: false; error: string } {
  const bad = (error: string) => ({ ok: false as const, error });
  const name = v.name.trim(), headline = v.headline.trim(), message = v.message.trim();
  if (!name || name.length > 80) return bad("Give the campaign a name of up to 80 characters.");
  if (headline.length > 60) return bad("Keep the headline to 60 characters.");
  if (message.length > 200) return bad("Keep the message to 200 characters.");
  const ends = v.ends ? day(v.ends, true) : null;
  if (v.ends && (!ends || Date.parse(ends) <= now.getTime())) return bad("Choose an end date from today onwards, or leave it empty.");
  const cap = whole(v.max_referrals, 1, 1_000_000), perPerson = whole(v.max_rewards_per_referrer, 1, 1000);
  if (cap === null) return bad("Choose how many friends can join, from 1 to 1,000,000.");
  if (perPerson === null) return bad("Choose how many friends one person can earn for, from 1 to 1,000.");
  const credits = v.reward === "credits";
  if (credits && perPerson > 10) return bad("A credits campaign pays one person for 10 friends at most.");
  const open = { name, headline: headline || null, message: message || null, ends_at: ends, max_referrals: cap, max_rewards_per_referrer: perPerson };
  if (started) return { ok: true, terms: open };

  const starts = v.starts ? day(v.starts, false) : now.toISOString();
  if (!starts) return bad("That start date is not valid.");
  if (ends && Date.parse(ends) <= Date.parse(starts)) return bad("The campaign must end after it starts.");
  const rewards = v.reward !== "none" && !credits;
  const referrer = rewards ? whole(v.referrer_days, 0, 365) : 0, friend = rewards ? whole(v.friend_days, 0, 365) : 0;
  if (referrer === null || friend === null) return bad("Free days must be between 0 and 365.");
  if (rewards && referrer + friend === 0) return bad("Give at least one free day to the inviter or the friend.");
  const transactions = whole(v.qualify_transactions, 1, 100), days = whole(v.qualify_active_days, 1, 30);
  const within = whole(v.qualify_within_days, 1, 180), claim = whole(v.claim_window_days, 1, 90);
  if (transactions === null) return bad("A friend must record from 1 to 100 transactions.");
  if (days === null) return bad("A friend must use OneLedger on 1 to 30 different days.");
  if (within === null || within < days) return bad("The time limit must be 1 to 180 days, and long enough for the different days you ask for.");
  if (claim === null) return bad("Friends need from 1 to 90 days to add the code.");
  const later = rewards ? whole(v.credits_per_friend || "0", 0, 100) : 0, months = whole(v.credit_valid_months || "6", 1, 24);
  if (later === null) return bad("Credits per friend must be between 0 and 100.");
  if (months === null) return bad("Credits must last from 1 to 24 months.");
  const milestones: Milestone[] = [];
  if (rewards) {
    for (const m of v.milestones) {
      if (!m.friends.trim() && !m.days.trim()) continue;
      const friends = whole(m.friends, 2, 1000), bonus = whole(m.days, 1, 365);
      if (friends === null || bonus === null) return bad("Each bonus needs 2 to 1,000 friends and 1 to 365 days.");
      if (milestones.some((x) => x.friends >= friends)) return bad("List bonuses from the fewest friends to the most.");
      milestones.push({ friends, days: bonus });
    }
    if (milestones.length > 5) return bad("Use five bonuses at most.");
  }
  return {
    ok: true, terms: {
      ...open, starts_at: starts, reward_mode: credits ? "credits" : rewards ? "premium_days" : "disabled", reward_plan: rewards ? v.reward : null,
      referrer_days: referrer, friend_days: friend, milestones, qualify_transactions: transactions, qualify_active_days: days,
      qualify_within_days: within, claim_window_days: claim, review_mode: v.review_mode,
      credits_per_friend: later, credit_valid_months: months,
    },
  };
}

/** Parses what the form posted. Anything unexpected falls back to the blank form's value. */
export function readValues(raw: unknown): Values {
  let v: Record<string, unknown> = {};
  try { v = JSON.parse(String(raw)) as Record<string, unknown> ?? {}; } catch { /* validated as blank below */ }
  const text = (k: keyof Values) => (typeof v[k] === "string" ? (v[k] as string).slice(0, 400) : "");
  return {
    name: text("name"), headline: text("headline"), message: text("message"),
    reward: v.reward === "household" || v.reward === "personal_plus" || v.reward === "credits" ? v.reward : "none",
    referrer_days: text("referrer_days"), friend_days: text("friend_days"),
    milestones: (Array.isArray(v.milestones) ? v.milestones.slice(0, 10) : []).map((m) => ({ friends: String(m?.friends ?? ""), days: String(m?.days ?? "") })),
    qualify_transactions: text("qualify_transactions"), qualify_active_days: text("qualify_active_days"),
    qualify_within_days: text("qualify_within_days"), claim_window_days: text("claim_window_days"),
    max_rewards_per_referrer: text("max_rewards_per_referrer"), max_referrals: text("max_referrals"),
    review_mode: v.review_mode === "manual" ? "manual" : "automatic", starts: text("starts"), ends: text("ends"),
    credits_per_friend: text("credits_per_friend"), credit_valid_months: text("credit_valid_months"),
  };
}

const n0 = (v: string): number => whole(v, 0, 1_000_000) ?? 0;
/** The most free days this campaign could ever give, if every place were taken in the costliest way. */
export function maxFreeDays(v: Values): number {
  if (v.reward === "none" || v.reward === "credits") return 0;
  const cap = n0(v.max_referrals);
  // Enough different inviters can fill every place, so the limit per person does not lower this.
  // Each bonus is reached by at most cap / friends people.
  return cap * (n0(v.friend_days) + n0(v.referrer_days))
    + v.milestones.reduce((sum, m) => sum + (n0(m.friends) ? Math.floor(cap / n0(m.friends)) * n0(m.days) : 0), 0);
}

export const planName = (plan: string | null): string => (plan === "personal_plus" ? "Personal" : "Personal Plus");
const days = (n: number): string => `${n} ${n === 1 ? "day" : "days"}`;
const free = (n: number): string => `${n} free ${n === 1 ? "day" : "days"}`;

export function offerTitle(v: Values): string {
  if (v.headline.trim()) return v.headline.trim();
  if (v.reward === "credits") return v.credits ? `Get ${v.credits} OneLedger Credits per friend` : "Get OneLedger Credits per friend";
  const get = n0(v.referrer_days), give = n0(v.friend_days);
  if (get && give) return get === give ? `Get ${free(get)}, and so does your friend` : `Get ${free(get)} while your friend gets ${free(give)}`;
  return get ? `Get ${free(get)}${n0(v.max_rewards_per_referrer) === 1 ? "" : " per friend"}` : `Your friends get ${free(give)}`;
}
export function qualifyText(v: Values): string {
  const t = n0(v.qualify_transactions), d = n0(v.qualify_active_days);
  return `record ${t} transaction${t === 1 ? "" : "s"}${d > 1 ? ` on ${d} different days` : ""} within ${days(n0(v.qualify_within_days))} of joining`;
}

/** One line for a list: who gets what. */
export const rewardLine = (c: Campaign): string => c.reward_mode === "disabled" ? "No reward" : c.reward_mode === "credits" ? `Inviter gets credits, up to ${c.max_rewards_per_referrer} friends`
  : [c.referrer_days ? `Inviter ${c.referrer_days} days` : "", c.friend_days ? `friend ${c.friend_days} days` : "", c.milestones.length ? `${c.milestones.length} bonus${c.milestones.length === 1 ? "" : "es"}` : ""].filter(Boolean).join(", ") + ` of ${planName(c.reward_plan)}`;
