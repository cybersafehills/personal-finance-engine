import { NextRequest } from "next/server";
import { mobileGet, mobilePost, mobilePostOptions, MobileApiError } from "../../../../lib/mobile-request";
import { supabaseSession } from "../../../../lib/supabase-session-server";
import { referralUrl, REFERRAL_CODE } from "../../../../lib/referrals/links";
import { siteUrl } from "../../../../lib/site-url";
export const OPTIONS = mobilePostOptions;
function requireEnabled() {
  if (process.env.REFERRALS_ENABLED !== "true") throw new MobileApiError(404, "unavailable");
}
export function GET(request: NextRequest) {
  return mobileGet(request, "referrals", async () => {
    requireEnabled();
    const supabase = await supabaseSession();
    const { data, error } = await supabase.rpc("my_referral_summary");
    if (error || !data) throw new MobileApiError(503, "unavailable");
    let url: string | null = null;
    try { url = typeof data.code === "string" ? referralUrl(siteUrl(), data.code) : null; } catch { /* unconfigured */ }
    return { summary: { ...data, url } };
  });
}
export function POST(request: NextRequest) {
  return mobilePost(request, "referrals", async body => {
    requireEnabled();
    const code = body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>).code : null;
    if (typeof code !== "string" || !REFERRAL_CODE.test(code)) throw new MobileApiError(400, "invalid_request");
    const supabase = await supabaseSession();
    const { error } = await supabase.rpc("claim_referral", { p_code: code });
    if (error) throw new MobileApiError(422, "referral_unavailable", "This invitation is inactive or your account is not eligible.");
    return { recorded: true };
  });
}
