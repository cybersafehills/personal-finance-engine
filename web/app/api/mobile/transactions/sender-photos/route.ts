import { NextRequest } from "next/server";

import {
  MobileApiError,
  mobilePost,
  mobilePostOptions,
} from "../../../../../lib/mobile-request";
import { parsePhotosRequest } from "../../../../../lib/transfer-photos/core";
import { loadSenderPhotos } from "../../../../../lib/transfer-photos/server";

// POST /api/mobile/transactions/sender-photos
//   { transactionIds: uuid[] (max 100), have?: version[] }
// One call for a whole page of activity. A POST so ids stay out of URLs. Only
// transaction ids are accepted: no profile id, avatar URL or object key. Empty
// when the feature is off. See docs/transfer-profile-photos.md.

export const OPTIONS = mobilePostOptions;

export function POST(request: NextRequest) {
  return mobilePost(request, "sender-photos", async (body) => {
    const parsed = parsePhotosRequest(body);
    if (!parsed) throw new MobileApiError(422, "invalid_request");
    return await loadSenderPhotos(parsed);
  });
}
