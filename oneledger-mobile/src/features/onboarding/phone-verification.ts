import { bearerPost } from "@/api/bearer";
import { getLocale, getMessages } from "@/i18n";

// Text-message verification of a mobile number, through POST /api/mobile/phones.
// "unavailable" means this server or build doesn't verify numbers (switched off,
// not configured): setup then carries on with the unverified contact number.

export type PhoneResult =
  | { kind: "ok"; body: Record<string, unknown> }
  | { kind: "unavailable" }
  | { kind: "error"; message: string };

async function call(body: Record<string, unknown>): Promise<PhoneResult> {
  const res = await bearerPost("/api/mobile/phones", { ...body, locale: getLocale() });
  if (res.kind === "unconfigured") return { kind: "unavailable" };
  if (res.kind !== "response") return { kind: "error", message: getMessages().phone.manage.unreachable };
  const json = (typeof res.body === "object" && res.body !== null ? res.body : {}) as Record<string, unknown>;
  if (res.status === 200) return { kind: "ok", body: json };
  if (res.status === 404 || json.error === "feature_disabled") return { kind: "unavailable" };
  return { kind: "error", message: typeof json.message === "string" ? json.message : getMessages().phone.manage.verifyFailed };
}

export const sendPhoneCode = (phone: string) => call({ action: "start", phone });
export const checkPhoneCode = (challengeId: string, code: string) => call({ action: "confirm", challengeId, code });
export const makePhonePrimary = (phoneId: string) => call({ action: "primary", phoneId });
export const removePhone = (phoneId: string) => call({ action: "remove", phoneId });
