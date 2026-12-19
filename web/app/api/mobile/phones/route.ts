import { NextRequest } from "next/server";

import { isPhoneVerificationEnabled } from "../../../../lib/phone-numbers/gate";
import { changePhoneNumber, confirmVerification, listPhoneNumbers, startVerification } from "../../../../lib/phone-numbers/service";
import { smsLocale } from "../../../../lib/phone-numbers/words";
import { MobileApiError, mobileGet, mobilePost, mobilePostOptions } from "../../../../lib/mobile-request";

// GET /api/mobile/phones - the person's verified numbers. POST - verify the
// signed-in person's mobile number from the app. { action: "start", phone } texts a code; { action: "confirm",
// challengeId, code } checks it; { action: "primary", phoneId } chooses the
// transaction number, { action: "remove", phoneId } forgets one. POST is 403 feature_disabled while verification is off,
// so the app falls back to saving an unverified contact number.

export const OPTIONS = mobilePostOptions;

export function GET(request: NextRequest) {
  return mobileGet(request, "phones-read", async () => ({
    enabled: isPhoneVerificationEnabled(),
    phones: await listPhoneNumbers(),
  }));
}

export function POST(request: NextRequest) {
  return mobilePost(request, "phones", async (body, { userId }) => {
    if (!isPhoneVerificationEnabled()) {
      throw new MobileApiError(403, "feature_disabled", "Phone verification isn't available yet.");
    }
    const b = (body ?? {}) as Record<string, unknown>;
    const text = (v: unknown) => (typeof v === "string" && v.length <= 64 ? v : null);

    // The language the app is showing: the text message and errors follow it.
    const locale = smsLocale(b.locale);

    const result = b.action === "start" && text(b.phone)
      ? await startVerification(userId, text(b.phone)!, locale)
      : b.action === "confirm" && text(b.challengeId) && text(b.code)
      ? await confirmVerification(userId, text(b.challengeId)!, text(b.code)!, locale)
      : b.action === "primary" && text(b.phoneId)
      ? await changePhoneNumber("primary", text(b.phoneId)!, locale)
      : b.action === "remove" && text(b.phoneId)
      ? await changePhoneNumber("remove", text(b.phoneId)!, locale)
      : null;
    if (!result) throw new MobileApiError(422, "invalid_request", "Send a phone number or a code.");
    // Setup resumed after verifying: nothing left to do for this number.
    if (!result.ok && "alreadyVerified" in result) return { alreadyVerified: true };
    if (!result.ok) throw new MobileApiError(422, "not_verified", result.error);
    return result;
  });
}
