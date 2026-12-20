// Referral codes, links and the summary both the web and the phone read. Pure: no I/O.
// The database decides everything here (20270317000000); this only checks shapes and writes words.

/** A short code (no I, O, 0 or 1), or the long code of an invitation shared before short codes. */
export const REFERRAL_CODE = /^([0-9a-f]{32}|[2-9A-HJ-NP-Z]{8})$/;

/** The code in what someone typed or pasted: a code in any case, with spaces or a dash, or a whole invitation link. */
export function referralCodeFrom(input: string): string | null {
  const text = input.trim();
  if (text.length > 400) return null;
  const inLink = /\/join\/([0-9A-Za-z]{8,32})(?:[/?#\s]|$)/.exec(text)?.[1];
  const raw = inLink ?? text.replace(/[\s-]/g, "");
  if (/^[0-9a-f]{32}$/i.test(raw)) return raw.toLowerCase();
  const short = raw.toUpperCase();
  return REFERRAL_CODE.test(short) ? short : null;
}

/** "K7MP 2QXR": easier to read out. Long codes are left alone. */
export const spacedCode = (code: string): string => (code.length === 8 ? `${code.slice(0, 4)} ${code.slice(4)}` : code);

export type RewardPlan = "personal_plus" | "household";
export type ReferralOffer = {
  headline: string | null;
  message: string | null;
  /** Null for a campaign that pays credits instead of free days. */
  plan: RewardPlan | null;
  /** OneLedger Credits the inviter gets per friend; 0 for a free-days campaign. */
  credits: number;
  /** Days until those credits expire; null when they do not. */
  creditDays: number | null;
  referrerDays: number;
  friendDays: number;
  milestones: { friends: number; days: number }[];
  qualifyTransactions: number;
  qualifyActiveDays: number;
  qualifyWithinDays: number;
  claimWindowDays: number;
  maxRewards: number;
  reviewed: boolean;
  endsAt: string | null;
};
export type ReferralReward = {
  id: string;
  kind: "referrer" | "friend" | "milestone";
  friends: number | null;
  plan: RewardPlan;
  days: number;
  status: "saved" | "scheduled" | "running" | "used" | "revoked";
  startsAt: string | null;
  endsAt: string | null;
  earnedAt: string;
};
export type ReferralInvitation = {
  status: "attributed" | "review" | "qualified" | "rejected" | "revoked" | "expired";
  /** The friend earns something when they count. */
  rewards: boolean;
  plan: RewardPlan | null;
  days: number;
  transactions: number;
  transactionsNeeded: number;
  activeDays: number;
  activeDaysNeeded: number;
  until: string;
};
export type ReferralSummary = {
  available: boolean;
  campaign: string;
  code: string | null;
  url: string | null;
  /** Null when no campaign runs, or the running one gives no reward. */
  offer: ReferralOffer | null;
  canApply: boolean;
  joined: number;
  waiting: number;
  counted: number;
  rewards: ReferralReward[];
  invitation: ReferralInvitation | null;
};

type Raw = Record<string, unknown>;
const isRecord = (v: unknown): v is Raw => typeof v === "object" && v !== null && !Array.isArray(v);
const count = (v: unknown): number => (typeof v === "number" && Number.isSafeInteger(v) && v >= 0 ? v : 0);
const text = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);
const when = (v: unknown): string | null => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? v : null);
const rewardPlan = (v: unknown): RewardPlan | null => (v === "personal_plus" || v === "household" ? v : null);
const oneOf = <T extends string>(v: unknown, all: readonly T[]): T | null => (all as readonly unknown[]).includes(v) ? (v as T) : null;

export function parseOffer(raw: unknown): ReferralOffer | null {
  if (!isRecord(raw)) return null;
  const credits = raw.reward === "credits" ? count(raw.credits) : 0;
  const plan = credits ? null : rewardPlan(raw.plan);
  if (!plan && !credits) return null;
  return {
    headline: text(raw.headline), message: text(raw.message), plan, credits, creditDays: count(raw.credit_days) || null,
    referrerDays: credits ? 0 : count(raw.referrer_days), friendDays: credits ? 0 : count(raw.friend_days),
    milestones: (Array.isArray(raw.milestones) ? raw.milestones : []).flatMap((m) =>
      isRecord(m) && count(m.friends) > 0 && count(m.days) > 0 ? [{ friends: count(m.friends), days: count(m.days) }] : []),
    qualifyTransactions: count(raw.qualify_transactions), qualifyActiveDays: count(raw.qualify_active_days),
    qualifyWithinDays: count(raw.qualify_within_days), claimWindowDays: count(raw.claim_window_days),
    maxRewards: count(raw.max_rewards), reviewed: raw.reviewed === true, endsAt: when(raw.ends_at),
  };
}

/** An older server sends only `available`, `campaign`, `url` and `history`; everything else then reads as none. */
export function parseReferralSummary(raw: Raw, url: string | null): ReferralSummary {
  const code = typeof raw.code === "string" && REFERRAL_CODE.test(raw.code) ? raw.code : null;
  const invitation = isRecord(raw.invitation) ? raw.invitation : null;
  const status = oneOf(invitation?.status, ["attributed", "review", "qualified", "rejected", "revoked", "expired"] as const);
  return {
    available: raw.available === true,
    campaign: text(raw.campaign) ?? "Invitations",
    code, url,
    offer: parseOffer(raw.offer),
    canApply: raw.can_apply === true,
    joined: count(raw.joined), waiting: count(raw.waiting), counted: count(raw.counted),
    rewards: (Array.isArray(raw.rewards) ? raw.rewards : []).flatMap((r): ReferralReward[] => {
      if (!isRecord(r)) return [];
      const kind = oneOf(r.kind, ["referrer", "friend", "milestone"] as const);
      const state = oneOf(r.status, ["saved", "scheduled", "running", "used", "revoked"] as const);
      const plan = rewardPlan(r.plan);
      const earnedAt = when(r.earned_at);
      if (!kind || !state || !plan || !earnedAt || typeof r.id !== "string") return [];
      return [{ id: r.id, kind, status: state, plan, earnedAt, days: count(r.days), friends: count(r.milestone_friends) || null, startsAt: when(r.starts_at), endsAt: when(r.ends_at) }];
    }),
    invitation: invitation && status ? {
      status, rewards: invitation.rewards === true, plan: rewardPlan(invitation.plan), days: count(invitation.days),
      transactions: count(invitation.transactions), transactionsNeeded: count(invitation.transactions_needed),
      activeDays: count(invitation.active_days), activeDaysNeeded: count(invitation.active_days_needed),
      until: when(invitation.until) ?? "",
    } : null,
  };
}

// ---------------------------------------------------------------------------
// Words. One place, so the web, the phone and the console preview say the same thing.
// ---------------------------------------------------------------------------
export const rewardPlanLabel = (plan: RewardPlan | null): string => (plan === "household" ? "Personal Plus" : "Personal");
export const daysOf = (n: number): string => `${n} ${n === 1 ? "day" : "days"}`;
const plural = (n: number, one: string): string => `${n} ${one}${n === 1 ? "" : "s"}`;

/** Credits campaigns are also worded in French; the free-days wording is English only. */
export type ReferralLanguage = "en" | "fr";
type Days = Pick<ReferralOffer, "plan" | "referrerDays" | "friendDays"> & { credits?: number };
/** "Give 14 days, get 30 days of Personal Plus" */
export function offerTitle(o: Days & { headline?: string | null }, lang: ReferralLanguage = "en"): string {
  if (o.headline) return o.headline;
  if (o.credits) return lang === "fr" ? `Recevez ${o.credits} crédits OneLedger par ami` : `Get ${o.credits} OneLedger Credits per friend`;
  const plan = rewardPlanLabel(o.plan);
  if (o.referrerDays && o.friendDays) {
    return o.referrerDays === o.friendDays ? `${daysOf(o.referrerDays)} of ${plan} for you both` : `Give ${daysOf(o.friendDays)}, get ${daysOf(o.referrerDays)} of ${plan}`;
  }
  return o.referrerDays ? `Get ${daysOf(o.referrerDays)} of ${plan} per friend` : `Give friends ${daysOf(o.friendDays)} of ${plan}`;
}

/** What a friend has to do, in one sentence fragment: "record 5 transactions on 3 different days within 30 days of joining". */
export function qualifyText(o: Pick<ReferralOffer, "qualifyTransactions" | "qualifyActiveDays" | "qualifyWithinDays">, lang: ReferralLanguage = "en"): string {
  if (lang === "fr") {
    const days = o.qualifyActiveDays > 1 ? ` sur ${o.qualifyActiveDays} jours différents` : "";
    return `enregistre ${plural(o.qualifyTransactions, "transaction")}${days} dans les ${o.qualifyWithinDays} jours suivant son inscription`;
  }
  const spread = o.qualifyActiveDays > 1 ? ` on ${o.qualifyActiveDays} different days` : "";
  return `record ${plural(o.qualifyTransactions, "transaction")}${spread} within ${daysOf(o.qualifyWithinDays)} of joining`;
}

/** The rules, in the order people ask about them. Shown wherever the offer is. */
export function offerRules(o: ReferralOffer, formatDate: (iso: string) => string, lang: ReferralLanguage = "en"): string[] {
  if (o.credits) return creditRules(o, formatDate, lang);
  const plan = rewardPlanLabel(o.plan);
  return [
    `Your friend must be new to OneLedger and add your code within ${daysOf(o.claimWindowDays)} of confirming their email.`,
    `They count once they ${qualifyText(o)}.${o.reviewed ? " OneLedger then checks each one." : ""}`,
    `Free days are ${plan} for the personal Space. They start on their own, one after another, and cannot be exchanged for money.`,
    `If you already have ${plan} or a higher plan, your days are saved and start when that plan ends. They do not change or cancel a subscription.`,
    `${o.maxRewards === 1 ? "You can earn for one friend" : `You can earn for up to ${o.maxRewards} friends`} in this campaign. OneLedger may hold or take back days earned with fake or duplicate accounts.`,
    ...(o.endsAt ? [`The offer ends on ${formatDate(o.endsAt)}. Friends who joined before then still count.`] : []),
  ];
}

function creditRules(o: ReferralOffer, formatDate: (iso: string) => string, lang: ReferralLanguage): string[] {
  if (lang === "fr") return [
    `Votre ami doit être nouveau sur OneLedger et ajouter votre code dans les ${o.claimWindowDays} jours suivant la confirmation de son e-mail.`,
    `Il compte dès qu’il ${qualifyText(o, "fr")}.${o.reviewed ? " OneLedger vérifie ensuite chaque cas." : ""}`,
    `Vous recevez ${o.credits} crédits OneLedger pour chaque ami qui compte${o.creditDays ? ` ; ils expirent après ${o.creditDays} jours` : ""}. Ils servent à payer des relevés, des rapports et des évaluations par IA, et ne sont pas échangeables contre de l’argent.`,
    `Vous pouvez gagner des crédits pour ${o.maxRewards === 1 ? "un ami" : `${o.maxRewards} amis au maximum`} dans cette campagne. OneLedger peut reprendre les crédits non utilisés obtenus avec de faux comptes ou des doublons.`,
    ...(o.endsAt ? [`L’offre se termine le ${formatDate(o.endsAt)}. Les amis inscrits avant cette date comptent toujours.`] : []),
  ];
  return [
    `Your friend must be new to OneLedger and add your code within ${daysOf(o.claimWindowDays)} of confirming their email.`,
    `They count once they ${qualifyText(o)}.${o.reviewed ? " OneLedger then checks each one." : ""}`,
    `You get ${o.credits} OneLedger Credits for each friend who counts${o.creditDays ? `; they expire after ${daysOf(o.creditDays)}` : ""}. Credits pay for statements, reports and AI assessments, and cannot be exchanged for money.`,
    `${o.maxRewards === 1 ? "You can earn for one friend" : `You can earn for up to ${o.maxRewards} friends`} in this campaign. OneLedger may take back unused credits earned with fake or duplicate accounts.`,
    ...(o.endsAt ? [`The offer ends on ${formatDate(o.endsAt)}. Friends who joined before then still count.`] : []),
  ];
}

/** The line under the offer's title when the campaign has no message of its own. */
export function offerBlurb(o: Pick<ReferralOffer, "credits">, lang: ReferralLanguage = "en"): string {
  if (!o.credits) return "When a friend gets going, the free days are added for you.";
  return lang === "fr" ? "Quand un ami est bien lancé, les crédits vous sont ajoutés." : "When a friend gets going, the credits are added for you.";
}

/** The three steps of a credits offer: title and detail. */
export function creditSteps(o: ReferralOffer, lang: ReferralLanguage = "en"): [string, string][] {
  return lang === "fr" ? [
    ["Partagez votre code", "Envoyez-le à une personne nouvelle sur OneLedger."],
    ["Elle s’inscrit et l’utilise", `Votre ami ajoute votre code, puis il ${qualifyText(o, "fr")}.`],
    ["Les crédits sont ajoutés", `Vous recevez ${o.credits} crédits OneLedger. Rien à réclamer.`],
  ] : [
    ["Share your code", "Send it to someone who is new to OneLedger."],
    ["They join and use it", `Your friend adds your code, then they ${qualifyText(o)}.`],
    ["The credits are added", `You get ${o.credits} OneLedger Credits. There is nothing to claim.`],
  ];
}

export function shareMessage(summary: Pick<ReferralSummary, "offer" | "code" | "url">, lang: ReferralLanguage = "en"): string {
  if (lang === "fr" && summary.offer?.credits) {
    const mine = summary.code?.length === 8 ? ` Mon code est ${summary.code}.` : "";
    return `J’utilise OneLedger pour suivre mon argent. Rejoignez-moi.${mine}${summary.url ? ` ${summary.url}` : ""}`;
  }
  const gift = summary.offer?.friendDays ? ` You get ${daysOf(summary.offer.friendDays)} of ${rewardPlanLabel(summary.offer.plan)} free once you are up and running.` : "";
  const code = summary.code?.length === 8 ? ` My code is ${summary.code}.` : "";
  return `I use OneLedger to keep track of my money. Join me.${gift}${code}${summary.url ? ` ${summary.url}` : ""}`;
}

/** The next bonus still ahead, or null. */
export const nextMilestone = (o: ReferralOffer, counted: number): { friends: number; days: number } | null =>
  o.milestones.find((m) => m.friends > counted) ?? null;

/** Free days earned that were not taken back. */
export const earnedDays = (rewards: readonly ReferralReward[]): number =>
  rewards.reduce((sum, r) => sum + (r.status === "revoked" ? 0 : r.days), 0);

export function rewardTitle(r: ReferralReward): string {
  const what = `${daysOf(r.days)} of ${rewardPlanLabel(r.plan)}`;
  return r.kind === "friend" ? `${what} for joining` : r.kind === "milestone" ? `${what}, bonus for ${r.friends} friends` : `${what} for a friend`;
}
export function rewardState(r: ReferralReward, formatDate: (iso: string) => string): string {
  switch (r.status) {
    case "running": return `Running until ${formatDate(r.endsAt!)}`;
    case "scheduled": return `Starts ${formatDate(r.startsAt!)}`;
    case "saved": return "Saved until your current plan ends";
    case "used": return `Used, ended ${formatDate(r.endsAt!)}`;
    case "revoked": return "Taken back after a check";
  }
}

export function invitationText(i: ReferralInvitation): { title: string; detail: string } {
  const gift = i.rewards && i.plan ? `${daysOf(i.days)} of ${rewardPlanLabel(i.plan)}` : null;
  switch (i.status) {
    case "attributed": return gift
      ? { title: `${gift} waiting for you`, detail: "Keep recording your money. Your free days start as soon as both bars are full." }
      : { title: "Your invitation is recorded", detail: "Thank the friend who invited you." };
    case "review": return { title: "Almost there", detail: "You have done your part. OneLedger is checking the invitation." };
    case "qualified": return { title: "Your invitation counted", detail: gift ? `You earned ${gift}.` : "Thank the friend who invited you." };
    case "expired": return { title: "This invitation has run out", detail: "The time to use it has passed. Everything in your account stays as it is." };
    default: return { title: "This invitation did not count", detail: "If you think that is a mistake, contact support." };
  }
}
