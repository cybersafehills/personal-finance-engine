import "server-only";
import { supabaseServer } from "../supabase-server";
import { supabaseSession } from "../supabase-session-server";
import { formatLocalMsisdn, normalizeRwandaMsisdn } from "../pay/phone";
import { equalHash, generateCode, hashCode } from "./otp";
import { sendSms } from "./sms";
import { PHONE_SERVER_WORDS, type SmsLocale } from "./words";
import { quotaKey, uuid, type PhoneActor } from "./security";
import { phoneVerificationAvailable } from "./gate";

export type PhoneNumber = { id: string; msisdn: string; display: string; isPrimary: boolean };
type Failure = { ok: false; error: string; status: string; retryAfter?: number; alreadyVerified?: true };
export type StartResult = { ok: true; challengeId: string; display: string; pending: boolean; retryAfter: number } | Failure;
export type ConfirmResult = { ok: true; phoneId: string; isPrimary: boolean } | Failure;

export async function listPhoneNumbers(): Promise<PhoneNumber[]> {
  const supabase = await supabaseSession();
  const { data, error } = await supabase.from("user_phone_numbers")
    .select("id, msisdn, is_primary").order("is_primary", { ascending: false }).order("created_at", { ascending: true });
  if (error) throw new Error("phone_list_unavailable");
  return (data ?? []).map((r) => ({ id: r.id as string, msisdn: r.msisdn as string,
    display: formatLocalMsisdn(r.msisdn as string), isPrimary: r.is_primary as boolean }));
}

const keys = (actor: PhoneActor, number: string) => ({
  p_user_key: quotaKey("user", actor.id), p_number_key: quotaKey("number", number),
  p_network_key: quotaKey("network", actor.network),
});
const failure = (status: string, error: string, retryAfter?: number): Failure => ({ ok: false, status, error, retryAfter });

export async function startVerification(actor: PhoneActor, input: string, locale: SmsLocale = "en", operation?: string, resend = false): Promise<StartResult> {
  const words = PHONE_SERVER_WORDS[locale];
  if (!await phoneVerificationAvailable(actor.id)) return failure("disabled", words.unavailable);
  const { normalized } = normalizeRwandaMsisdn(input);
  if (!normalized || input.length > 64 || !/^[+\d\s()-]+$/.test(input)) return failure("invalid", words.badNumber);
  if (operation !== undefined && !uuid(operation)) return failure("invalid", words.sendFailed);
  const id = operation ?? crypto.randomUUID();
  const admin = supabaseServer();
  // A first proof assigns a primary. Require recent authentication before any
  // paid operation that would need it for confirmation.
  if (!actor.recent) {
    const { count, error: ownError } = await admin.from("user_phone_numbers").select("id", { count: "exact", head: true }).eq("user_id", actor.id);
    if (ownError) return failure("send_failed", words.sendFailed);
    if (count === 0) return failure("reauth", words.reauth);
  }
  if (!resend) {
    const { data: active, error: resumeError } = await admin.rpc("resume_phone_sms", { p_user: actor.id, p_msisdn: normalized, p_id: id, p_user_key: quotaKey("user", actor.id), p_number_key: quotaKey("number", normalized) });
    if (resumeError) return failure("send_failed", words.sendFailed);
    if (active) {
      switch (active.status) {
        case "accepted": case "dispatching": case "unknown":
          return { ok: true, challengeId: active.id, display: formatLocalMsisdn(normalized), pending: active.status !== "accepted", retryAfter: active.retry_after ?? 0 };
        case "already_verified": return { ...failure("already_verified", words.alreadyVerified), alreadyVerified: true };
        case "reserved": return failure("wait", words.wait(60), 60);
        case "expired": return failure("expired", words.expired);
        case "limit": return failure("limited", words.limited);
        default: return failure("send_failed", words.sendFailed);
      }
    }
  }
  const code = generateCode();
  const { data, error } = await admin.rpc("reserve_phone_sms", {
    p_id: id, p_user: actor.id, p_msisdn: normalized,
    p_hash: await hashCode(process.env.PHONE_OTP_SECRET!, actor.id, normalized, code, id),
    ...keys(actor, normalized),
  });
  if (error || !data) return failure("send_failed", words.sendFailed);
  const result = data as { status: string; id?: string; retry_after?: number };
  const success = (pending: boolean): StartResult => ({ ok: true, challengeId: result.id ?? id, display: formatLocalMsisdn(normalized), pending, retryAfter: 60 });
  switch (result.status) {
    case "reserved_new": break;
    case "accepted": return success(false);
    case "dispatching": case "unknown": return success(true);
    case "reserved": return failure("wait", words.wait(60), 60);
    case "not_sent": return failure("send_failed", words.sendFailed);
    case "already_verified": return { ...failure("already_verified", words.alreadyVerified), alreadyVerified: true };
    case "too_many_numbers": return failure("full", words.full);
    case "wait": return failure("wait", words.wait(result.retry_after ?? 60), result.retry_after ?? 60);
    case "disabled": return failure("disabled", words.unavailable);
    case "expired": return failure("expired", words.expired);
    default: return failure("limited", words.limited);
  }
  const { data: claimed, error: claimError } = await admin.rpc("claim_phone_sms", { p_id: id });
  if (claimError || claimed !== true) return failure("send_failed", words.sendFailed);
  const sent = await sendSms(normalized, words.sms(code));
  const { error: finishError } = await admin.rpc("finish_phone_sms", {
    p_id: id, p_state: sent.state,
    p_provider_id: sent.state === "accepted" ? sent.providerId : null,
    p_charge: sent.state === "accepted" ? sent.charge : null,
  });
  if (finishError) return success(true); // never repeat a possibly accepted send
  return sent.state === "not_sent" ? failure("send_failed", words.sendFailed, 60) : success(sent.state === "unknown");
}

export async function confirmVerification(actor: PhoneActor, challengeId: string, typed: string, locale: SmsLocale = "en"): Promise<ConfirmResult> {
  const words = PHONE_SERVER_WORDS[locale];
  if (!await phoneVerificationAvailable(actor.id)) return failure("disabled", words.unavailable);
  const code = typed.replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return failure("invalid", words.codeShape);
  if (!uuid(challengeId)) return failure("expired", words.expired);
  const admin = supabaseServer();
  const { data: challenge, error: readError } = await admin.from("phone_verification_codes")
    .select("msisdn,code_hash").eq("id", challengeId).eq("user_id", actor.id).maybeSingle();
  if (readError) return failure("check_failed", words.checkFailed);
  if (!challenge) return failure("expired", words.expired);
  const hash = await hashCode(process.env.PHONE_OTP_SECRET!, actor.id, challenge.msisdn, code, challengeId);
  const { data, error } = await admin.rpc("confirm_phone_sms", {
    p_user: actor.id, p_id: challengeId, p_match: equalHash(challenge.code_hash, hash), p_recent: actor.recent,
    ...keys(actor, challenge.msisdn),
  });
  if (error || !data) return failure("check_failed", words.checkFailed);
  const result = data as { status: string; phone_id?: string; is_primary?: boolean; attempts_left?: number };
  switch (result.status) {
    case "verified": return { ok: true, phoneId: result.phone_id!, isPrimary: result.is_primary === true };
    case "wrong": return failure("wrong", words.triesLeft(result.attempts_left ?? 0));
    case "locked": return failure("locked", words.locked);
    case "too_many_numbers": return failure("full", words.full);
    case "reauth": return failure("reauth", words.reauth);
    case "limit": return failure("limited", words.limited);
    case "disabled": return failure("disabled", words.unavailable);
    default: return failure("expired", words.expired);
  }
}

export async function changePhoneNumber(actor: PhoneActor, action: "primary" | "remove", id: string, locale: SmsLocale = "en"): Promise<{ ok: true } | Failure> {
  const words = PHONE_SERVER_WORDS[locale];
  if (!await phoneVerificationAvailable(actor.id)) return failure("disabled", words.unavailable);
  if (!uuid(id)) return failure("invalid", words.updateFailed);
  const { data, error } = await supabaseServer().rpc("change_verified_phone", {
    p_user: actor.id, p_id: id, p_action: action, p_recent: actor.recent,
  });
  if (!error && data === "ok") return { ok: true };
  return data === "reauth" ? failure("reauth", words.reauth) : failure("update_failed", words.updateFailed);
}
