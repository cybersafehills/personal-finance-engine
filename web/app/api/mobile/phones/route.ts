import { NextRequest } from "next/server";
import { phoneVerificationAvailable } from "../../../../lib/phone-numbers/gate";
import { changePhoneNumber, confirmVerification, listPhoneNumbers, startVerification } from "../../../../lib/phone-numbers/service";
import { phoneActor } from "../../../../lib/phone-numbers/security";
import { smsLocale } from "../../../../lib/phone-numbers/words";
import { MobileApiError, mobileGet, mobilePost, mobilePostOptions } from "../../../../lib/mobile-request";
import { mobileAccessToken } from "../../../../lib/mobile-session-context";

export const OPTIONS = mobilePostOptions;

export function GET(request: NextRequest) {
  return mobileGet(request, "phones-read", async () => {
    const actor = await phoneActor(request.headers, mobileAccessToken() ?? undefined);
    if (!actor) throw new MobileApiError(403, "unauthorized");
    return { enabled: await phoneVerificationAvailable(actor.id), phones: await listPhoneNumbers() };
  });
}

export function POST(request: NextRequest) {
  return mobilePost(request, "phones", async (body, { token }) => {
    const actor = await phoneActor(request.headers, token);
    if (!actor) throw new MobileApiError(403, "unauthorized");
    const b = (body ?? {}) as Record<string, unknown>;
    const text = (v: unknown) => typeof v === "string" && v.length <= 64 ? v : null;
    const locale = smsLocale(b.locale);
    const result = b.action === "start" && text(b.phone)
      ? await startVerification(actor, text(b.phone)!, locale, b.operationId === undefined ? undefined : text(b.operationId) ?? "invalid", b.resend === true)
      : b.action === "confirm" && text(b.challengeId) && text(b.code)
      ? await confirmVerification(actor, text(b.challengeId)!, text(b.code)!, locale)
      : b.action === "primary" && text(b.phoneId)
      ? await changePhoneNumber(actor, "primary", text(b.phoneId)!, locale)
      : b.action === "remove" && text(b.phoneId)
      ? await changePhoneNumber(actor, "remove", text(b.phoneId)!, locale)
      : null;
    if (!result) throw new MobileApiError(422, "invalid_request", "Send a phone number or a code.");
    if (!result.ok) {
      if (result.status === "already_verified") return { alreadyVerified: true };
      if (result.status === "disabled") throw new MobileApiError(403, "feature_disabled", result.error);
      throw new MobileApiError(result.status === "limited" || result.status === "wait" ? 429 : 422, result.status, result.error, result.retryAfter);
    }
    if ("pending" in result && result.pending && b.contractVersion !== 2) {
      throw new MobileApiError(503, "send_pending", smsLocale(b.locale) === "fr" ? "Le message est peut-être en cours d’envoi. Revenez dans un instant." : "The message may still be on its way. Try again shortly.");
    }
    return result;
  });
}
