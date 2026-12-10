// Fold, the OneLedger guide: the supplied stills and where messages may use
// them. Pure (no framework imports) so `deno test` covers the mapping.

export type FoldPose =
  | "welcome"
  | "spending-review"
  | "guide"
  | "seated"
  | "thinking";

export type FoldAsset = {
  /** Versioned path: replace art under a new /vN/ so no cache serves a mix. */
  src: string;
  /** Native pixels. Never display above half of this (2x screens). */
  width: number;
  height: number;
  /** Reserved for approved character animation. None has been supplied, so
   *  the still is the whole treatment; do not fake limb movement from it. */
  clip?: never;
};

const still = (pose: FoldPose, width: number, height: number): FoldAsset => ({
  src: `/brand/oneledger/fold/v1/${pose}.webp`,
  width,
  height,
});

export const FOLD_ASSETS: Record<FoldPose, FoldAsset> = {
  welcome: still("welcome", 298, 434),
  "spending-review": still("spending-review", 260, 428),
  guide: still("guide", 433, 440),
  seated: still("seated", 640, 635),
  thinking: still("thinking", 452, 776),
};

// Fold speaks only for OneLedger's own guidance. Both maps are allowlists
// keyed on identifiers that already exist, so anything new - and every
// security, access, payment, budget-warning or membership message - stays
// plain until someone adds it here on purpose.

/**
 * notifications.event_key -> Fold avatar in the in-app inbox. Deliberately
 * empty today. The one OneLedger-authored insight event,
 * insight.forecast_update, can say money may run out or flag an unusual
 * payment (lib/intelligence/summary.ts), and nothing stored on the row tells
 * those apart from a calm update. Add an event only if every message it can
 * carry suits a friendly face.
 */
const NOTIFICATION_POSES: Readonly<Record<string, FoldPose>> = {};

/** Poses drawn for email: transparent PNGs scaled to 2x of the size they are shown at. */
export type EmailFoldPose =
  | "spending-review"
  | "confirm-email"
  | "invitation"
  | "statement-ready";

export const EMAIL_FOLD_ASSETS: Record<
  EmailFoldPose,
  { path: string; width: number; height: number }
> = {
  "spending-review": {
    path: "/brand/oneledger/fold/v1/email-spending-review.png",
    width: 73,
    height: 120,
  },
  "confirm-email": {
    path: "/brand/oneledger/fold/v1/email-confirm-email.png",
    width: 72,
    height: 120,
  },
  invitation: {
    path: "/brand/oneledger/fold/v1/email-invitation.png",
    width: 124,
    height: 120,
  },
  "statement-ready": {
    path: "/brand/oneledger/fold/v1/email-statement-ready.png",
    width: 74,
    height: 120,
  },
};

// Emails that may carry Fold, by send category (web/lib/emails.ts) or, for the Supabase
// Auth emails that are rendered ahead of time, by name. Allowed on purpose: the daily
// report (calm days only), the sign-up confirmation, the invitation and "statement ready".
// Every other email, in particular security notices, sign-in codes and password resets,
// stays plain.
const EMAIL_POSES: Readonly<Record<string, EmailFoldPose>> = {
  daily_report: "spending-review",
  confirm_email: "confirm-email",
  invite: "invitation",
  scheduled_statement: "statement-ready",
};

const lookup = <T>(map: Readonly<Record<string, T>>, key: string): T | null =>
  Object.hasOwn(map, key) ? map[key] : null;

export const foldPoseForNotification = (eventKey: string): FoldPose | null =>
  lookup(NOTIFICATION_POSES, eventKey);

/**
 * Fold on an in-app card. The fixed event allowlist above stays empty on
 * purpose; the one exception is an optional campaign note whose APPROVED
 * template was marked Fold-voiced. The database refuses to mark protective
 * (security / billing-dispute) copy as Fold-voiced, and only the
 * `engagement.campaign` event is ever considered, so a payment, security or
 * membership notification can never pick Fold up from its metadata.
 */
export function foldPoseForNotificationRow(
  eventKey: string,
  metadata: unknown,
): FoldPose | null {
  const fixed = foldPoseForNotification(eventKey);
  if (fixed) return fixed;
  if (
    eventKey === "engagement.campaign" && typeof metadata === "object" &&
    metadata !== null && (metadata as Record<string, unknown>).fold === true
  ) {
    return "guide";
  }
  return null;
}

export const foldPoseForEmail = (category: string): EmailFoldPose | null =>
  lookup(EMAIL_POSES, category);

/** The PNG for an email (WebP and SVG are unreliable in mail). */
export function foldEmailImage(
  category: string,
  origin: string | undefined,
  enabled: boolean,
  warnings: number,
): { src: string; width: number; height: number } | null {
  if (
    !enabled || warnings > 0 || !origin || !foldPoseForEmail(category) ||
    !/^https:\/\/[a-z0-9.-]+(:\d+)?\/?$/i.test(origin)
  ) {
    return null;
  }
  const pose = foldPoseForEmail(category)!;
  const asset = EMAIL_FOLD_ASSETS[pose];
  return {
    src: `${origin.replace(/\/$/, "")}${asset.path}`,
    width: asset.width,
    height: asset.height,
  };
}

export function foldEmailHeader(
  category: string,
  origin: string | undefined,
  enabled: boolean,
  warnings: number,
): string {
  const image = foldEmailImage(category, origin, enabled, warnings);
  return image
    ? `<img src="${image.src}" width="${image.width}" height="${image.height}" alt="" style="display:block;border:0;margin:0 0 8px;">`
    : "";
}
