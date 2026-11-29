import "server-only";

import {
  isSmsReconciliationEnabled,
  smsReconciliationMode,
} from "../pay/gate";
import { getActiveWorkspaceId } from "../queries";
import { supabaseServer } from "../supabase-server";
import { supabaseSession } from "../supabase-session-server";
import {
  authorizedSenderPhotos,
  isProfilePhotoSharingEnabled,
  MAX_PHOTO_BYTES,
  type PhotoShare,
  type PhotosRequest,
  type SenderPhotosReply,
  type SenderRow,
  toPhotoShare,
} from "./core";

const BUCKET = "profile-avatars";
const READ_TIMEOUT_MS = 4000;

/** Null for anything but the caller's own payment of a payment request. Never throws. */
export async function loadPhotoShare(intentId: string): Promise<PhotoShare | null> {
  if (!isProfilePhotoSharingEnabled(process.env)) return null;
  try {
    const { data, error } = await (await supabaseSession()).rpc(
      "payment_request_photo_option",
      { p_intent_id: intentId },
    );
    if (error) return null;
    return toPhotoShare(data, {
      enabled: true,
      verifiable: isSmsReconciliationEnabled(await getActiveWorkspaceId()) &&
        smsReconciliationMode() === "apply",
    });
  } catch {
    return null;
  }
}

/**
 * Record the choice sent with a hand-off. Only a literal `true` shares; the
 * database records it once and refuses it when there is no eligible photo.
 * Never throws: a failure means nothing is shared.
 */
export async function recordPhotoChoice(intentId: string, body: unknown): Promise<void> {
  if (!isProfilePhotoSharingEnabled(process.env)) return;
  const share = (body as { shareProfilePhoto?: unknown } | null)?.shareProfilePhoto === true;
  try {
    await (await supabaseSession()).rpc("set_payment_request_photo_choice", {
      p_intent_id: intentId,
      p_share: share,
    });
  } catch {
    /* fail closed */
  }
}

async function readPhoto(path: string): Promise<string | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      (async () => {
        const { data, error } = await supabaseServer().storage.from(BUCKET).download(path);
        if (error || !data || data.size > MAX_PHOTO_BYTES) return null;
        const bytes = Buffer.from(await data.arrayBuffer());
        return bytes[0] === 0xff && bytes[1] === 0xd8 ? bytes.toString("base64") : null;
      })(),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), READ_TIMEOUT_MS);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Wires the real lookups into authorizedSenderPhotos (core.ts). Ordinary
 * transaction RLS decides what the viewer may see (membership, tenancy, source
 * visibility). The bytes are returned in the reply, so no URL, path or token is
 * ever issued and revocation takes effect on the next request.
 */
export function loadSenderPhotos(request: PhotosRequest): Promise<SenderPhotosReply> {
  return authorizedSenderPhotos(isProfilePhotoSharingEnabled(process.env), request, {
    visibleIncoming: async (asked) => {
      const { data, error } = await (await supabaseSession())
        .from("transactions")
        .select("id")
        .in("id", asked)
        .eq("direction", "in");
      if (error) throw new Error("visibility check failed");
      return (data ?? []).map((t) => t.id as string);
    },
    resolve: async (ids) => {
      const { data, error } = await supabaseServer().rpc("payment_request_sender_photos", {
        p_transaction_ids: ids,
      });
      if (error) throw new Error("sender lookup failed");
      return (data ?? []) as SenderRow[];
    },
    read: readPhoto,
  });
}
