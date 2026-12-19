import { NextRequest } from "next/server";

import { isPhoneVerificationEnabled } from "../../../../lib/phone-numbers/gate";
import { changePhoneNumber, confirmVerification, startVerification } from "../../../../lib/phone-numbers/service";
import { MobileApiError, mobilePost, mobilePostOptions } from "../../../../lib/mobile-request";

// POST /api/mobile/phones - verify the signed-in person's mobile number from the
// app. { action: "start", phone } texts a code; { action: "confirm",
// challengeId, code } checks it; { action: "primary", phoneId } chooses the
// transaction number. 403 feature_disabled while verification is off,
// so the app falls back to saving an unverified contact number.

export const OPTIONS = mobilePostOptions;

export function POST(request: NextRequest) {
  return mobilePost(request, "phones", async (body, { userId }) => {
    if (!isPhoneVerificationEnabled()) {
      throw new MobileApiError(403, "feature_disabled", "Phone verification isn't available yet.");
    }
    const b = (body ?? {}) as Record<string, unknown>;
    const text = (v: unknown) => (typeof v === "string" && v.length <= 64 ? v : null);

    const result = b.action === "start" && text(b.phone)
      ? await startVerification(userId, text(b.phone)!)
      : b.action === "confirm" && text(b.challengeId) && text(b.code)
      ? await confirmVerification(userId, text(b.challengeId)!, text(b.code)!)
      : b.action === "primary" && text(b.phoneId)
      ? await changePhoneNumber("primary", text(b.phoneId)!)
      : null;
    if (!result) throw new MobileApiError(422, "invalid_request", "Send a phone number or a code.");
    // Setup resumed after verifying: nothing left to do for this number.
    if (!result.ok && "alreadyVerified" in result) return { alreadyVerified: true };
    if (!result.ok) throw new MobileApiError(422, "not_verified", result.error);
    return result;
  });
}
