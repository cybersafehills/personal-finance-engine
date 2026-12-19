import "server-only";
import { supabaseServer } from "../supabase-server";
import { supabaseSession } from "../supabase-session-server";
import { formatLocalMsisdn, normalizeRwandaMsisdn } from "../pay/phone";
import { generateCode, hashCode, smsText } from "./otp";
import { sendSms } from "./sms";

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

const FAILED = "Couldn't send the code. Try again in a moment.";
const LIMITED = "Too many codes have been sent. Try again later.";

export async function startVerification(userId: string, input: string): Promise<StartResult> {
  const { normalized } = normalizeRwandaMsisdn(input);
  if (!normalized) return { ok: false, error: "Enter a Rwandan mobile number, e.g. 078 812 3456." };

  const code = generateCode();
  const admin = supabaseServer();
  const { data, error } = await admin.rpc("start_phone_verification", {
    p_user: userId,
    p_msisdn: normalized,
    p_code_hash: await hashCode(process.env.PHONE_OTP_SECRET!, userId, normalized, code),
  });
  if (error) {
    console.error("start_phone_verification failed:", error.message);
    return { ok: false, error: FAILED };
  }
  const res = data as { status: string; id?: string; retry_after?: number };
  switch (res.status) {
    case "send":
      break;
    case "already_verified":
      return { ok: false, error: "You've already verified that number.", alreadyVerified: true };
    case "too_many_numbers":
      return { ok: false, error: "You can keep up to 3 numbers. Remove one first." };
    case "wait":
      return { ok: false, error: `Wait ${res.retry_after ?? 60} seconds before asking for another code.` };
    default:
      return { ok: false, error: LIMITED };
  }
  // A refused send keeps its row: retrying a broken gateway stays throttled.
  if (!(await sendSms(normalized, smsText(code)))) return { ok: false, error: FAILED };
  return { ok: true, challengeId: res.id!, display: formatLocalMsisdn(normalized) };
}

export async function confirmVerification(userId: string, challengeId: string, typed: string): Promise<ConfirmResult> {
  const code = typed.replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return { ok: false, error: "Enter the 6-digit code." };
  const expired = { ok: false as const, error: "That code has expired. Ask for a new one." };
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
    return { ok: false, error: "Couldn't check the code. Try again." };
  }
  const res = data as { status: string; phone_id?: string; is_primary?: boolean; attempts_left?: number };
  switch (res.status) {
    case "verified":
      return { ok: true, phoneId: res.phone_id!, isPrimary: res.is_primary === true };
    case "wrong":
      return { ok: false, error: res.attempts_left ? `That code isn't right. ${res.attempts_left} tries left.` : "That code isn't right. Ask for a new one." };
    case "locked":
      return { ok: false, error: "Too many wrong tries. Ask for a new code." };
    case "too_many_numbers":
      return { ok: false, error: "You can keep up to 3 numbers. Remove one first." };
    default:
      return expired;
  }
}

export async function changePhoneNumber(action: "primary" | "remove", id: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await supabaseSession();
  const { error } = await supabase.rpc(action === "primary" ? "set_primary_phone_number" : "remove_phone_number", { p_id: id });
  return error ? { ok: false, error: "Couldn't update your numbers. Try again." } : { ok: true };
}
