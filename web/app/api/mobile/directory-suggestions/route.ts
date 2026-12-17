import { NextRequest } from "next/server";
import { MobileApiError, mobilePost, mobilePostOptions } from "../../../../lib/mobile-request";
import { submitDirectorySuggestion } from "../../../pay/suggest/actions";
export const OPTIONS = mobilePostOptions;
export function POST(request: NextRequest) {
  return mobilePost(request, "directory-suggestions", async raw => {
    const body = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>).body : null;
    if (typeof body !== "string" || body.length > 500 || /[\u0000-\u001f\u007f-\u009f]/.test(body)) throw new MobileApiError(400, "invalid_request");
    const result = await submitDirectorySuggestion({ suggestion_type: "new_service", body });
    if (!result.ok) throw new MobileApiError(422, "suggestion_rejected", result.error);
    return { submitted: true };
  });
}
