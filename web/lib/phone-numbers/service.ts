import "server-only";
import { supabaseServer } from "../supabase-server";
import { supabaseSession } from "../supabase-session-server";
import { formatLocalMsisdn, normalizeRwandaMsisdn } from "../pay/phone";
import { generateCode, hashCode } from "./otp";
import { sendSms } from "./sms";
import { PHONE_SERVER_WORDS, type SmsLocale } from "./words";

// Shared by the web server actions and POST /api/mobile/phones. Callers MUST
// have checked the gate and identity: `userId` is trusted here, because only
// service_role may start or check a code (20270328000000).

export type PhoneNumber = { id: string; msisdn: string; display: string; isPrimary: boolean };

export type StartResult =
  | { ok: true; challengeId: string; display: string }
  | { ok: false; error: string; alreadyVerified?: true };
export type ConfirmResult =
  | { ok: true; phoneId: string; isPrimary: boolean }
  | { ok: false; error: string };

/** The signed-in person's numbers, primary first. Empty when unreadable (or before the migration). */
export async function listPhoneNumbers(): Promise<PhoneNumber[]> {
  const supabase = await supabaseSession();
  const { data, error } = await supabase
    .from("user_phone_numbers")
    .select("id, msisdn, is_primary")
    .order("is_primary", { ascending: false })
    .order("created_at", { ascending: true });
  if (error) return [];
  return (data ?? []).map((r) => ({
    id: r.id as string,
    msisdn: r.msisdn as string,
    display: formatLocalMsisdn(r.msisdn as string),
    isPrimary: r.is_primary as boolean,
  }));
}

export async function startVerification(userId: string, input: string, locale: SmsLocale = "en"): Promise<StartResult> {
  const words = PHONE_SERVER_WORDS[locale];
  const { normalized } = normalizeRwandaMsisdn(input);
  if (!normalized) return { ok: false, error: words.badNumber };

  const code = generateCode();
  const admin = supabaseServer();
  const { data, error } = await admin.rpc("start_phone_verification", {
    p_user: userId,
    p_msisdn: normalized,
    p_code_hash: await hashCode(process.env.PHONE_OTP_SECRET!, userId, normalized, code),
  });
  if (error) {
    console.error("start_phone_verification failed:", error.message);
    return { ok: false, error: words.sendFailed };
  }
  const res = data as { status: string; id?: string; retry_after?: number };
  switch (res.status) {
    case "send":
      break;
    case "already_verified":
      return { ok: false, error: words.alreadyVerified, alreadyVerified: true };
    case "too_many_numbers":
      return { ok: false, error: words.full };
    case "wait":
      return { ok: false, error: words.wait(res.retry_after ?? 60) };
    default:
      return { ok: false, error: words.limited };
  }
  // A refused send keeps its row: retrying a broken gateway stays throttled.
  if (!(await sendSms(normalized, words.sms(code)))) return { ok: false, error: words.sendFailed };
  return { ok: true, challengeId: res.id!, display: formatLocalMsisdn(normalized) };
}

export async function confirmVerification(userId: string, challengeId: string, typed: string, locale: SmsLocale = "en"): Promise<ConfirmResult> {
  const words = PHONE_SERVER_WORDS[locale];
  const code = typed.replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return { ok: false, error: words.codeShape };
  const expired = { ok: false as const, error: words.expired };
  const admin = supabaseServer();

  // The hash is bound to the number, so read which number this challenge was for.
  const { data: challenge } = await admin
    .from("phone_verification_codes")
    .select("msisdn")
    .eq("id", challengeId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!challenge) return expired;

  const { data, error } = await admin.rpc("check_phone_verification", {
    p_user: userId,
    p_id: challengeId,
    p_code_hash: await hashCode(process.env.PHONE_OTP_SECRET!, userId, challenge.msisdn as string, code),
  });
  if (error) {
    console.error("check_phone_verification failed:", error.message);
    return { ok: false, error: words.checkFailed };
  }
  const res = data as { status: string; phone_id?: string; is_primary?: boolean; attempts_left?: number };
  switch (res.status) {
    case "verified":
      return { ok: true, phoneId: res.phone_id!, isPrimary: res.is_primary === true };
    case "wrong":
      return { ok: false, error: res.attempts_left ? words.triesLeft(res.attempts_left) : words.wrong };
    case "locked":
      return { ok: false, error: words.locked };
    case "too_many_numbers":
      return { ok: false, error: words.full };
    default:
      return expired;
  }
}

export async function changePhoneNumber(action: "primary" | "remove", id: string, locale: SmsLocale = "en"): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await supabaseSession();
  const { error } = await supabase.rpc(action === "primary" ? "set_primary_phone_number" : "remove_phone_number", { p_id: id });
  return error ? { ok: false, error: PHONE_SERVER_WORDS[locale].updateFailed } : { ok: true };
}
