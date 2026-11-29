// Fold, the OneLedger guide: the supplied stills and where messages may use
// them. Mirrors web/lib/brand/fold.ts; keep the allowlist identical.

export type FoldPose = "welcome" | "spending-review" | "guide" | "seated" | "thinking";

/** Native pixel sizes. Display at no more than a third of these (3x screens). */
export const FOLD_ASSETS: Record<FoldPose, { source: number; width: number; height: number }> = {
  welcome: { source: require("../../../assets/fold/welcome.webp"), width: 298, height: 434 },
  "spending-review": { source: require("../../../assets/fold/spending-review.webp"), width: 260, height: 428 },
  guide: { source: require("../../../assets/fold/guide.webp"), width: 433, height: 440 },
  seated: { source: require("../../../assets/fold/seated.webp"), width: 640, height: 635 },
  thinking: { source: require("../../../assets/fold/thinking.webp"), width: 452, height: 776 },
};

// An allowlist keyed on the existing notifications.event_key, deliberately
// empty today: insight.forecast_update can carry a run-out or unusual-payment
// warning, and every other event is a warning, money, access or membership
// message. See web/lib/brand/fold.ts.
const NOTIFICATION_POSES: Readonly<Record<string, FoldPose>> = {};

export const foldPoseForNotification = (eventKey: string): FoldPose | null =>
  Object.prototype.hasOwnProperty.call(NOTIFICATION_POSES, eventKey) ? NOTIFICATION_POSES[eventKey] : null;
