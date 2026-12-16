import type { CaptureHealth } from "@/features/capture/capture";
import { healthDisplay } from "@/features/capture/health-display";
import { iosHealthState, lastHeardLabel, type IosDeviceStatus } from "@/features/ios-shortcuts/ios-health";
import type { ShortcutDeliveryStatus } from "@/features/pairing/pairing";

// What Automatic Tracking says on More and in Settings, from the same real signals
// each platform already has (the server's record of the iPhone connection; the
// Android engine's own health). The screens only present this.

export type ConsoleTone = "neutral" | "positive" | "attention";

export type ConsoleModel = {
  tone: ConsoleTone;
  /** Short status word shown in the pill. */
  status: string;
  /** One line of plain explanation. */
  detail: string;
  /** What tapping does, in a word or two. */
  action: string;
  /** The action asks the person to do something (set up, fix), not just look. */
  cta: boolean;
  /** Worth a banner on More: setup is unfinished, broken, or a message was refused. */
  banner: boolean;
  route: "/shortcuts" | "/connect" | "/capture";
};

const IOS_ROUTE = "/shortcuts" as const;

export const CHECKING: ConsoleModel = { tone: "neutral", status: "Checking…", detail: "Checking your connection.", action: "Open", cta: false, banner: false, route: IOS_ROUTE };

export function iosConsoleModel(
  data: { device: IosDeviceStatus | null; finished: boolean; delivery: ShortcutDeliveryStatus | null; now: number } | null,
  failed: boolean,
): ConsoleModel {
  if (failed) return { tone: "attention", status: "Can’t check", detail: "Status unavailable.", action: "Open", cta: false, banner: false, route: IOS_ROUTE };
  if (!data) return CHECKING;
  const { device, finished, delivery, now } = data;
  if (!device) {
    return { tone: "neutral", status: "Not set up", detail: "Add transactions automatically.", action: "Set up", cta: true, banner: true, route: IOS_ROUTE };
  }
  if (device.status !== "active") return { tone: "attention", status: "Off", detail: "This iPhone was disconnected.", action: "Set up again", cta: true, banner: true, route: IOS_ROUTE };
  if (!delivery) return { tone: "attention", status: "Can’t check", detail: "Connected. Message status is unavailable.", action: "Check it", cta: true, banner: false, route: IOS_ROUTE };
  if (!finished && !delivery.captureAt) {
    return { tone: "attention", status: "Almost done", detail: "Turn on the automation.", action: "Finish setup", cta: true, banner: true, route: IOS_ROUTE };
  }
  if (delivery.rejection && Date.parse(delivery.rejection.created_at) > Date.parse(delivery.captureAt ?? "1970-01-01")) {
    return { tone: "attention", status: "Needs attention", detail: "The latest message couldn't be added.", action: "Check it", cta: true, banner: true, route: IOS_ROUTE };
  }
  // A setup test updates last_used_at too; only captureAt proves a message arrived.
  switch (iosHealthState({ ...device, lastUsedAtIso: delivery.captureAt }, now)) {
    case "working":
      return { tone: "positive", status: "Receiving", detail: `Last message ${lastHeardLabel(delivery.captureAt!, now)}.`, action: "View", cta: false, banner: false, route: IOS_ROUTE };
    case "waiting":
      return { tone: "neutral", status: "Waiting", detail: "Setup complete. Waiting for a MoMo message.", action: "View", cta: false, banner: false, route: IOS_ROUTE };
    case "quiet":
      return { tone: "attention", status: "Quiet", detail: "Nothing received lately.", action: "Check it", cta: true, banner: false, route: IOS_ROUTE };
    case "disconnected":
      return { tone: "attention", status: "Off", detail: "This iPhone was disconnected.", action: "Set up again", cta: true, banner: true, route: IOS_ROUTE };
  }
}

export function androidConsoleModel(health: (Pick<CaptureHealth, "state"> & Partial<Pick<CaptureHealth, "pendingCount">>) | null, failed: boolean): ConsoleModel {
  if (failed) return { tone: "attention", status: "Can’t check", detail: "Status unavailable.", action: "Open", cta: false, banner: false, route: "/capture" };
  if (!health) return { ...CHECKING, route: "/capture" };
  const display = healthDisplay(health.state);
  const needsAction = display.action !== "none";
  const action = display.action === "allow_access" ? "Fix this" : display.action === "reconnect" ? "Connect again" : needsAction ? "Set up" : "View";
  const detail = health.state === "setup_required"
    ? "Add transactions automatically."
    : display.action === "allow_access" ? "Needs permission to read messages."
    : display.action === "reconnect" ? "This phone was disconnected."
    : health.state === "degraded" ? `${health.pendingCount ?? 0} messages waiting to send. Open status to check.`
    : health.state === "send_failed_permanent" ? "Some messages couldn't be sent. Open status to check."
    : display.variant === "positive" ? "Ready to forward recognised MoMo messages."
    : "Needs your attention.";
  return { tone: display.variant === "positive" ? "positive" : needsAction || display.variant === "attention" ? "attention" : "neutral", status: needsAction && health.state === "setup_required" ? "Not set up" : display.label, detail, action, cta: needsAction, banner: needsAction || display.variant === "attention", route: needsAction ? "/connect" : "/capture" };
}

export const WEB_CONSOLE: ConsoleModel = { tone: "neutral", status: "iPhone", detail: "Add transactions from your iPhone.", action: "Set up", cta: true, banner: true, route: IOS_ROUTE };
