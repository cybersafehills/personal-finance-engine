import "server-only";
import { supabaseServer } from "../supabase-server";

export function isPhoneVerificationEnabled(): boolean {
  return process.env.PHONE_VERIFICATION_ENABLED === "true" &&
    (process.env.PHONE_OTP_SECRET?.length ?? 0) >= 32 &&
    (process.env.PHONE_RATE_LIMIT_SECRET?.length ?? 0) >= 32 &&
    !!process.env.PINDO_API_TOKEN && !!process.env.PINDO_SENDER_ID &&
    /^[A-Z]{3}$/.test(process.env.PINDO_COST_CURRENCY ?? "") &&
    Number.isSafeInteger(Number(process.env.PINDO_COST_MINOR_SCALE)) && Number(process.env.PINDO_COST_MINOR_SCALE) > 0;
}

export async function phoneVerificationAvailable(userId: string): Promise<boolean> {
  if (!isPhoneVerificationEnabled()) return false;
  const allowed = (process.env.PHONE_VERIFICATION_USER_ALLOWLIST ?? "").split(",").map((id) => id.trim());
  if (!allowed.includes("*") && !allowed.includes(userId)) return false;
  const { data, error } = await supabaseServer().from("phone_sms_control")
    .select("enabled,max_charge_minor,daily_cap_minor,currency").eq("singleton", true).maybeSingle();
  if (error) throw new Error("phone_control_unavailable");
  return data?.enabled === true && data.max_charge_minor > 0 && data.daily_cap_minor > 0 && data.currency === process.env.PINDO_COST_CURRENCY;
}

export async function phoneVerificationForSession(): Promise<boolean> {
  if (!isPhoneVerificationEnabled()) return false;
  const { supabaseSession } = await import("../supabase-session-server");
  const { mobileAccessToken } = await import("../mobile-session-context");
  const { data } = await (await supabaseSession()).auth.getUser(mobileAccessToken() ?? undefined);
  return !!data.user && phoneVerificationAvailable(data.user.id);
}
