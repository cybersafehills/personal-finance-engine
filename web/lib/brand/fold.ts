// Fold, the OneLedger guide: the supplied stills and where messages may use
// them. Pure (no framework imports) so `deno test` covers the mapping.

export type FoldPose = "welcome" | "spending-review" | "guide" | "seated" | "thinking";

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

/** web/lib/emails.ts send category -> Fold header image. */
const EMAIL_POSES: Readonly<Record<string, FoldPose>> = {
  daily_report: "spending-review",
};

const lookup = (map: Readonly<Record<string, FoldPose>>, key: string): FoldPose | null =>
  Object.hasOwn(map, key) ? map[key] : null;

export const foldPoseForNotification = (eventKey: string): FoldPose | null =>
  lookup(NOTIFICATION_POSES, eventKey);

export const foldPoseForEmail = (category: string): FoldPose | null =>
  lookup(EMAIL_POSES, category);

/** The one hosted email image (PNG: WebP and SVG are unreliable in mail). */
const EMAIL_IMAGE = { path: "/brand/oneledger/fold/v1/email-spending-review.png", width: 73, height: 120 };

/**
 * An optional decorative header for an eligible email, or "". The URL is a
 * fixed first-party path with no query: nothing about the recipient or the
 * message goes into it. Only an https origin is used, so a local or
 * misconfigured SITE_URL yields no image rather than a broken one. A message
 * carrying any warning stays plain.
 */
export function foldEmailImage(category: string, origin: string | undefined, enabled: boolean, warnings: number): { src: string; width: number; height: number } | null {
  if (!enabled || warnings > 0 || !origin || !foldPoseForEmail(category) || !/^https:\/\/[a-z0-9.-]+(:\d+)?\/?$/i.test(origin)) {
    return null;
  }
  return { src: `${origin.replace(/\/$/, "")}${EMAIL_IMAGE.path}`, width: EMAIL_IMAGE.width, height: EMAIL_IMAGE.height };
}

export function foldEmailHeader(category: string, origin: string | undefined, enabled: boolean, warnings: number): string {
  const image = foldEmailImage(category, origin, enabled, warnings);
  return image ? `<img src="${image.src}" width="${image.width}" height="${image.height}" alt="" style="display:block;border:0;margin:0 0 8px;">` : "";
}
