import type { CaptureHealth } from "@/features/capture/capture";
import { healthDisplay } from "@/features/capture/health-display";
import { iosHealthState, lastHeardLabel, type IosDeviceStatus } from "@/features/ios-shortcuts/ios-health";
import type { ShortcutDeliveryStatus } from "@/features/pairing/pairing";
import { getMessages } from "@/i18n/messages";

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

/** The server's reason when a bank or Airtel message has no wallet to go to. */
export const NO_WALLET = "NO_MATCHING_WALLET";

const IOS_ROUTE = "/shortcuts" as const;

const words = () => getMessages().connect.tracking;

export const CHECKING: ConsoleModel = { tone: "neutral", get status() { return words().checking; }, get detail() { return words().checkingDetail; }, get action() { return words().open; }, cta: false, banner: false, route: IOS_ROUTE };

export function iosConsoleModel(
  data: { device: IosDeviceStatus | null; finished: boolean; delivery: ShortcutDeliveryStatus | null; now: number } | null,
  failed: boolean,
): ConsoleModel {
  const w = words();
  if (failed) return { tone: "attention", status: w.cantCheck, detail: w.statusUnavailable, action: w.open, cta: false, banner: false, route: IOS_ROUTE };
  if (!data) return CHECKING;
  const { device, finished, delivery, now } = data;
  if (!device) {
    return { tone: "neutral", status: w.notSetUp, detail: w.addAutomatically, action: w.setUp, cta: true, banner: true, route: IOS_ROUTE };
  }
  if (device.status !== "active") return { tone: "attention", status: w.off, detail: w.iphoneDisconnected, action: w.setUpAgain, cta: true, banner: true, route: IOS_ROUTE };
  if (!delivery) return { tone: "attention", status: w.cantCheck, detail: w.connectedUnknown, action: w.checkIt, cta: true, banner: false, route: IOS_ROUTE };
  if (!finished && !delivery.captureAt) {
    return { tone: "attention", status: w.almostDone, detail: w.turnOnAutomation, action: w.finishSetup, cta: true, banner: true, route: IOS_ROUTE };
  }
  if (delivery.rejection && Date.parse(delivery.rejection.created_at) > Date.parse(delivery.captureAt ?? "1970-01-01")) {
    return { tone: "attention", status: w.needsAttention, detail: delivery.rejection.reason_code === NO_WALLET ? w.latestNoWallet : w.latestRefused, action: w.checkIt, cta: true, banner: true, route: IOS_ROUTE };
  }
  // A setup test updates last_used_at too; only captureAt proves a message arrived.
  switch (iosHealthState({ ...device, lastUsedAtIso: delivery.captureAt }, now)) {
    case "working":
      return { tone: "positive", status: w.receiving, detail: w.lastMessage(lastHeardLabel(delivery.captureAt!, now)), action: w.view, cta: false, banner: false, route: IOS_ROUTE };
    case "waiting":
      return { tone: "neutral", status: w.waiting, detail: w.waitingDetail, action: w.view, cta: false, banner: false, route: IOS_ROUTE };
    case "quiet":
      return { tone: "attention", status: w.quiet, detail: w.quietDetail, action: w.checkIt, cta: true, banner: false, route: IOS_ROUTE };
    case "disconnected":
      return { tone: "attention", status: w.off, detail: w.iphoneDisconnected, action: w.setUpAgain, cta: true, banner: true, route: IOS_ROUTE };
  }
}

export function androidConsoleModel(health: (Pick<CaptureHealth, "state"> & Partial<Pick<CaptureHealth, "pendingCount">>) | null, failed: boolean): ConsoleModel {
  const w = words();
  if (failed) return { tone: "attention", status: w.cantCheck, detail: w.statusUnavailable, action: w.open, cta: false, banner: false, route: "/capture" };
  if (!health) return { ...CHECKING, route: "/capture" };
  const display = healthDisplay(health.state);
  const needsAction = display.action !== "none";
  const action = display.action === "allow_access" ? w.fixThis : display.action === "reconnect" ? w.connectAgain : needsAction ? w.setUp : w.view;
  const detail = health.state === "setup_required"
    ? w.addAutomatically
    : display.action === "allow_access" ? w.needsPermission
    : display.action === "reconnect" ? w.phoneDisconnected
    : health.state === "degraded" ? w.messagesWaiting(health.pendingCount ?? 0)
    : health.state === "send_failed_permanent" ? w.someFailed
    : display.variant === "positive" ? w.ready
    : w.needsYou;
  return { tone: display.variant === "positive" ? "positive" : needsAction || display.variant === "attention" ? "attention" : "neutral", status: needsAction && health.state === "setup_required" ? w.notSetUp : display.label, detail, action, cta: needsAction, banner: needsAction || display.variant === "attention", route: needsAction ? "/connect" : "/capture" };
}

export const WEB_CONSOLE: ConsoleModel = { tone: "neutral", get status() { return words().webStatus; }, get detail() { return words().webDetail; }, get action() { return words().setUp; }, cta: true, banner: true, route: IOS_ROUTE };
