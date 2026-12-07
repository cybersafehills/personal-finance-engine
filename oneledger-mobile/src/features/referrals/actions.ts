import { bearerGet, bearerPost, failureForOutcome } from "@/api/bearer";
import { config } from "@/lib/config";
export type ReferralSummary = { available: boolean; campaign: string; url: string | null; history: { status: string; count: number }[] };
export async function loadReferrals(): Promise<ReferralSummary> {
  const result = await bearerGet("/api/mobile/referrals");
  if (result.kind !== "response") throw new Error(failureForOutcome(result, "Invitations").message);
  const body = result.body as { ok?: boolean; summary?: Record<string, unknown> } | null;
  if (result.status !== 200 || body?.ok !== true || !body.summary) throw new Error("Invitations are unavailable. Please try again later.");
  return parseSummary(body.summary);
}
export function parseSummary(raw: Record<string, unknown>): ReferralSummary {
  let url: string | null = null;
  try {
    const u = new URL(String(raw.url));
    const allowed = new URL(config.apiBaseUrl);
    if (u.protocol === "https:" && u.origin === allowed.origin && !u.username && !u.password && !u.search && !u.hash && /^\/join\/[a-f0-9]{32}$/.test(u.pathname)) url = u.href;
  } catch { /* Refuse unconfigured/external share destinations. */ }
  const history = Array.isArray(raw.history) ? raw.history.flatMap(row => {
    if (typeof row !== "object" || !row || !["attributed", "qualified", "rejected", "revoked"].includes(row.status) || !Number.isSafeInteger(row.count) || row.count < 0) return [];
    return [{ status: String(row.status), count: Number(row.count) }];
  }) : [];
  return { available: raw.available === true, campaign: typeof raw.campaign === "string" ? raw.campaign : "Invitations", url, history };
}
export async function applyReferral(code: string): Promise<boolean> {
  if (!/^[0-9a-f]{32}$/.test(code)) return false;
  const result = await bearerPost("/api/mobile/referrals", { code });
  return result.kind === "response" && result.status === 200 && (result.body as { recorded?: boolean } | null)?.recorded === true;
}
