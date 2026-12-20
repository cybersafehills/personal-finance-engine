import { bearerGet, bearerPost, failureForOutcome } from "@/api/bearer";
import { getMessages } from "@/i18n/messages";
import { config } from "@/lib/config";
import { parseReferralSummary, REFERRAL_CODE, referralCodeFrom, type ReferralSummary } from "../../../../web/shared/referrals";

export type { ReferralSummary };

export async function loadReferrals(): Promise<ReferralSummary> {
  const result = await bearerGet("/api/mobile/referrals");
  if (result.kind !== "response") throw new Error(failureForOutcome(result, "Invitations").message);
  const body = result.body as { ok?: boolean; summary?: Record<string, unknown> } | null;
  if (result.status !== 200 || body?.ok !== true || !body.summary) throw new Error(getMessages().growth.referrals.unavailable);
  return parseReferralSummary(body.summary, shareUrl(body.summary.url));
}

// The API answers on one OneLedger address and invitation links use another, so the link's host is
// checked against the ones we own, not against the API's.
const OWN_HOSTS = ["oneledger.me", "www.oneledger.me", "app.oneledger.me"];

/** The invitation link, or null for anything that is not a plain https /join link on our own site. */
export function shareUrl(raw: unknown): string | null {
  try {
    const u = new URL(String(raw));
    const own = OWN_HOSTS.includes(u.host) || u.host === new URL(config.apiBaseUrl).host;
    const code = /^\/join\/([0-9A-Za-z]+)$/.exec(u.pathname)?.[1] ?? "";
    return own && u.protocol === "https:" && !u.username && !u.password && !u.search && !u.hash && REFERRAL_CODE.test(code) ? u.href : null;
  } catch { return null; }
}

export type ApplyResult = "recorded" | "unrecognised" | "refused" | "offline";

/** Records who invited this person. Takes a code, a spaced code or a whole invitation link. */
export async function applyReferral(typed: string): Promise<ApplyResult> {
  const code = referralCodeFrom(typed);
  if (!code) return "unrecognised";
  const result = await bearerPost("/api/mobile/referrals", { code });
  if (result.kind !== "response" || result.status >= 500) return "offline";
  return result.status === 200 && (result.body as { recorded?: boolean } | null)?.recorded === true ? "recorded" : "refused";
}
