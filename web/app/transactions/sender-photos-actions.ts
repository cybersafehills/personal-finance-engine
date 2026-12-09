"use server";

import { parsePhotosRequest } from "../../lib/transfer-photos/core";
import { loadSenderPhotos } from "../../lib/transfer-photos/server";

// The sender photo lookup for the rows on screen: the same server code the
// phone app's endpoint uses. An action is a public POST, so the input is
// validated here and every id is checked against the caller's own read access
// inside loadSenderPhotos before anything is resolved. Only inline JPEG data
// comes back - never a URL, a storage path or a user id - so revoking a share
// takes effect on the next load.

export type SenderSlot = { name: string | null; photo: string | null };
export type SenderPhotosResult = {
  enabled: boolean;
  slots: Record<string, SenderSlot>;
};

export async function fetchSenderPhotos(ids: unknown): Promise<SenderPhotosResult> {
  const none: SenderPhotosResult = { enabled: false, slots: {} };
  const parsed = parsePhotosRequest({ transactionIds: ids });
  if (!parsed) return none;
  try {
    const reply = await loadSenderPhotos(parsed);
    const slots: Record<string, SenderSlot> = {};
    for (const item of reply.items) {
      const data = item.sender?.photo ? reply.photos[item.sender.photo] : undefined;
      slots[item.transactionId] = {
        name: item.sender?.name?.trim() || null,
        photo: data && /^[A-Za-z0-9+/]+={0,2}$/.test(data)
          ? `data:image/jpeg;base64,${data}`
          : null,
      };
    }
    return { enabled: reply.enabled, slots };
  } catch {
    // A photo whose access can't be confirmed isn't shown.
    return { enabled: true, slots: {} };
  }
}
