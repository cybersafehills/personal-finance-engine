// Sender profile photos on payment-request transfers - the pure parts
// (docs/transfer-profile-photos.md). Who may see a photo is decided in the
// database (20270130000000); this only validates input and shapes the reply.
// Nothing here may put a user id, a storage path or a URL into a response.

export const MAX_TRANSACTION_IDS = 100;
export const MAX_PHOTOS_PER_REPLY = 20;
/**
 * The app uploads 512 px JPEGs (tens of KB). Anything much bigger is shown as
 * the fallback, well below the bucket's 2 MB limit.
 */
export const MAX_PHOTO_BYTES = 524_288;
/** Base64 characters per reply, comfortably under Vercel's 4.5 MB response limit. */
export const MAX_REPLY_PHOTO_CHARS = 3_000_000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VERSION = /^[0-9a-f]{32}$/;

/** Off unless both are exactly "true". Turning either off stops serving every photo. */
export function isProfilePhotoSharingEnabled(
  env: Record<string, string | undefined>,
): boolean {
  return env.PROFILE_PHOTO_SHARING_ENABLED === "true" &&
    env.PAYMENT_REQUESTS_ENABLED === "true";
}

export type PhotosRequest = { transactionIds: string[]; have: Set<string> };

export function parsePhotosRequest(body: unknown): PhotosRequest | null {
  if (typeof body !== "object" || body === null) return null;
  const { transactionIds, have } = body as Record<string, unknown>;
  if (
    !Array.isArray(transactionIds) ||
    transactionIds.length > MAX_TRANSACTION_IDS ||
    !transactionIds.every((v) => typeof v === "string" && UUID.test(v))
  ) return null;
  return {
    transactionIds: [...new Set(transactionIds as string[])],
    have: new Set(
      Array.isArray(have)
        ? have.slice(0, MAX_PHOTOS_PER_REPLY).filter((v): v is string =>
          typeof v === "string" && VERSION.test(v)
        )
        : [],
    ),
  };
}

/** A row of payment_request_sender_photos (service role only). */
export type SenderRow = {
  transaction_id: string;
  sender_name: string | null;
  avatar_path: string | null;
  sender_user_id: string | null;
};

/** The only object keys that may be read: the resolved sender's own folder. */
export function safeAvatarPath(row: SenderRow): string | null {
  const { avatar_path: path, sender_user_id: owner } = row;
  if (!path || !owner || !path.startsWith(`${owner}/`)) return null;
  return /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/.test(path) ? path : null;
}

/** Changes whenever the photo is replaced (object names are never reused). */
export async function photoVersion(path: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(path));
  return Array.from(new Uint8Array(d).slice(0, 16), (b) =>
    b.toString(16).padStart(2, "0")).join("");
}

export type SenderPhotosReply = {
  /** false = the feature is off; the app stops asking for a while. */
  enabled: boolean;
  items: {
    transactionId: string;
    /** null = show the fallback; says nothing about who paid. */
    sender: { name: string | null; photo: string | null } | null;
  }[];
  /** version -> base64 JPEG, only for versions the caller did not list in `have`. */
  photos: Record<string, string>;
};

/**
 * `read` returns the base64 JPEG for a path, or null when it can't be read. A
 * photo that can't be read becomes the fallback; it never fails the reply.
 */
export async function buildPhotosReply(
  rows: SenderRow[],
  have: Set<string>,
  read: (path: string) => Promise<string | null>,
): Promise<SenderPhotosReply> {
  const wanted = new Map<string, string>(); // version -> path
  const shaped = await Promise.all(rows.map(async (row) => {
    const path = safeAvatarPath(row);
    if (!path) return { transactionId: row.transaction_id, sender: null };
    const version = await photoVersion(path);
    if (wanted.size < MAX_PHOTOS_PER_REPLY || wanted.has(version)) {
      wanted.set(version, path);
    }
    return {
      transactionId: row.transaction_id,
      sender: {
        name: row.sender_name,
        photo: wanted.has(version) ? version : null,
      },
    };
  }));

  const photos: Record<string, string> = {};
  const unreadable = new Set<string>();
  const loaded = await Promise.all(
    [...wanted].filter(([version]) => !have.has(version)).map(
      async ([version, path]) =>
        [version, await read(path).catch(() => null)] as const,
    ),
  );
  // What doesn't fit is left out; the app has the others by its next request.
  let budget = MAX_REPLY_PHOTO_CHARS;
  for (const [version, data] of loaded) {
    if (data && data.length <= budget) {
      photos[version] = data;
      budget -= data.length;
    } else unreadable.add(version);
  }
  for (const item of shaped) {
    if (item.sender?.photo && unreadable.has(item.sender.photo)) {
      item.sender.photo = null;
    }
  }
  return { enabled: true, items: shaped, photos };
}

export type SenderLookups = {
  /** Under the VIEWER'S session: which of these incoming transactions may they read? */
  visibleIncoming: (ids: string[]) => Promise<string[]>;
  /** Service role. Must only ever be given ids that visibleIncoming returned. */
  resolve: (ids: string[]) => Promise<SenderRow[]>;
  read: (path: string) => Promise<string | null>;
};

/**
 * The authorization boundary of the photo endpoint, run on every request: the
 * viewer's own read access first, then the grant, for those ids only.
 */
export async function authorizedSenderPhotos(
  enabled: boolean,
  request: PhotosRequest,
  lookups: SenderLookups,
): Promise<SenderPhotosReply> {
  const none = { enabled, items: [], photos: {} };
  if (!enabled || request.transactionIds.length === 0) return none;
  const asked = new Set(request.transactionIds);
  const ids = (await lookups.visibleIncoming(request.transactionIds)).filter((id) =>
    asked.has(id)
  );
  if (ids.length === 0) return none;
  const allowed = new Set(ids);
  const rows = (await lookups.resolve(ids)).filter((r) => allowed.has(r.transaction_id));
  return buildPhotosReply(rows, request.have, lookups.read);
}

export type PhotoShare = {
  /** Whether the review screen may offer the control (nothing chosen yet). */
  canShare: boolean;
  /** What was recorded: null until the hand-off. */
  shared: boolean | null;
  revoked: boolean;
  /** The request owner's own text; not verified by OneLedger. */
  requestedBy: string;
};

export function toPhotoShare(
  raw: unknown,
  opts: { enabled: boolean; verifiable: boolean },
): PhotoShare | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.recipient !== "string") return null;
  return {
    // Without SMS matching in "apply" mode no payment is ever verified, so a
    // control would promise something that can't happen.
    canShare: opts.enabled && opts.verifiable && r.can_share === true,
    shared: typeof r.choice === "boolean" ? r.choice : null,
    revoked: r.revoked === true,
    requestedBy: r.recipient,
  };
}
