// How an iPhone's Shortcut connection is doing, from what the server knows:
// when the device credential was created and when it last sent something.
// iOS gives the app no direct view of the Shortcut, so this is the only
// honest signal (the Android engine has real on-device health; see
// features/capture/health-display.ts).

import { getMessages } from "@/i18n/messages";

export type IosHealthState =
  /** Heard from it recently. */
  | "working"
  /** Connected, nothing received yet, and it is still early. */
  | "waiting"
  /** Silent for a while (or never heard) - worth checking the automation. */
  | "quiet"
  /** The server revoked or paused the credential. */
  | "disconnected";

export type IosDeviceStatus = {
  status: "active" | "paused" | "revoked";
  createdAtIso: string;
  lastUsedAtIso: string | null;
};

const DAY_MS = 24 * 60 * 60 * 1000;
/** Quiet this long is worth a look; shorter is normal for a light MoMo user. */
export const QUIET_AFTER_DAYS = 7;
/** A brand-new connection gets this long before "nothing yet" becomes "quiet". */
export const WAITING_GRACE_DAYS = 3;

export function iosHealthState(device: IosDeviceStatus, nowMs: number): IosHealthState {
  if (device.status !== "active") return "disconnected";
  if (device.lastUsedAtIso) {
    return nowMs - new Date(device.lastUsedAtIso).getTime() <= QUIET_AFTER_DAYS * DAY_MS
      ? "working"
      : "quiet";
  }
  return nowMs - new Date(device.createdAtIso).getTime() <= WAITING_GRACE_DAYS * DAY_MS
    ? "waiting"
    : "quiet";
}

/** "just now" / "5 minutes ago" / "3 hours ago" / "2 days ago". */
export function lastHeardLabel(lastUsedAtIso: string, nowMs: number): string {
  const ms = Math.max(0, nowMs - new Date(lastUsedAtIso).getTime());
  const minutes = Math.floor(ms / 60_000);
  const words = getMessages().connect.iphone;
  if (minutes < 1) return words.justNow;
  if (minutes < 60) return words.minutesAgo(minutes);
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return words.hoursAgo(hours);
  return words.daysAgo(Math.floor(hours / 24));
}

export type IosHealthDisplay = {
  variant: "positive" | "neutral" | "attention";
  label: string;
  detail: string;
};

export function iosHealthDisplay(
  device: IosDeviceStatus,
  nowMs: number,
): IosHealthDisplay {
  const words = getMessages().connect.iphone.health;
  switch (iosHealthState(device, nowMs)) {
    case "working":
      return {
        variant: "positive",
        label: words.workingLabel,
        detail: words.workingDetail(lastHeardLabel(device.lastUsedAtIso!, nowMs)),
      };
    case "waiting":
      return {
        variant: "neutral",
        label: words.waitingLabel,
        detail: words.waitingDetail,
      };
    case "disconnected":
      return {
        variant: "attention",
        label: words.disconnectedLabel,
        detail: words.disconnectedDetail,
      };
    case "quiet":
      return {
        variant: "attention",
        label: words.quietLabel,
        detail: device.lastUsedAtIso
          ? words.quietHeard(lastHeardLabel(device.lastUsedAtIso, nowMs))
          : words.quietNever,
      };
  }
}

export type Troubleshooting = { problem: string; fix: string };

// The failures people actually hit with Shortcuts + Messages automations.
// Wording mirrors the setup steps in shortcuts.ts so the names match.
/** Read when drawn, so it follows the chosen language. */
const trouble = (id: "notFound" | "sender" | "confirm" | "nothingRecorded" | "reinstalled"): Troubleshooting => ({
  get problem() {
    return getMessages().connect.iphone.troubleshooting[id].problem;
  },
  get fix() {
    return getMessages().connect.iphone.troubleshooting[id].fix;
  },
});

export const IOS_TROUBLESHOOTING: Troubleshooting[] = [
  trouble("notFound"),
  trouble("sender"),
  trouble("confirm"),
  trouble("nothingRecorded"),
  trouble("reinstalled"),
];
