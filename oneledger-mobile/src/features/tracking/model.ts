import type { CaptureHealth } from "@/features/capture/capture";
import { healthDisplay } from "@/features/capture/health-display";
import { iosHealthState, type IosDeviceStatus } from "@/features/ios-shortcuts/ios-health";

// What the Automatic Tracking console on More says, from the same real signals
// each platform already has (the server's record of the iPhone connection; the
// Android engine's own health). The console only presents this.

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
  route: "/shortcuts" | "/connect" | "/capture";
};

const IOS_ROUTE = "/shortcuts" as const;

export const CHECKING: ConsoleModel = { tone: "neutral", status: "Checking…", detail: "Checking your connection.", action: "Open", cta: false, route: IOS_ROUTE };

export function iosConsoleModel(
  data: { device: IosDeviceStatus | null; finished: boolean; now: number } | null,
  failed: boolean,
): ConsoleModel {
  if (failed) return { tone: "attention", status: "Can’t check", detail: "Status unavailable.", action: "Open", cta: false, route: IOS_ROUTE };
  if (!data) return CHECKING;
  const { device, finished, now } = data;
  if (!device) {
    return { tone: "neutral", status: "Not set up", detail: "Add transactions automatically.", action: "Set up", cta: true, route: IOS_ROUTE };
  }
  if (device.status === "active" && !finished) {
    return { tone: "attention", status: "Almost done", detail: "Turn on the automation.", action: "Finish setup", cta: true, route: IOS_ROUTE };
  }
  switch (iosHealthState(device, now)) {
    case "working":
      return { tone: "positive", status: "On", detail: "Adding transactions automatically.", action: "View", cta: false, route: IOS_ROUTE };
    case "waiting":
      return { tone: "neutral", status: "On", detail: "Waiting for your first message.", action: "View", cta: false, route: IOS_ROUTE };
    case "quiet":
      return { tone: "attention", status: "Quiet", detail: "Nothing received lately.", action: "Check it", cta: true, route: IOS_ROUTE };
    case "disconnected":
      return { tone: "attention", status: "Off", detail: "This iPhone was disconnected.", action: "Set up again", cta: true, route: IOS_ROUTE };
  }
}

export function androidConsoleModel(health: Pick<CaptureHealth, "state"> | null, failed: boolean): ConsoleModel {
  if (failed) return { tone: "attention", status: "Can’t check", detail: "Status unavailable.", action: "Open", cta: false, route: "/capture" };
  if (!health) return { ...CHECKING, route: "/capture" };
  const display = healthDisplay(health.state);
  const needsAction = display.action !== "none";
  const action = display.action === "allow_access" ? "Fix this" : display.action === "reconnect" ? "Connect again" : needsAction ? "Set up" : "View";
  const detail = health.state === "setup_required"
    ? "Add transactions automatically."
    : display.action === "allow_access" ? "Needs permission to read messages."
    : display.action === "reconnect" ? "This phone was disconnected."
    : display.variant === "positive" ? "Adding transactions automatically."
    : "Needs your attention.";
  return { tone: display.variant === "positive" ? "positive" : needsAction || display.variant === "attention" ? "attention" : "neutral", status: needsAction && health.state === "setup_required" ? "Not set up" : display.label, detail, action, cta: needsAction, route: needsAction ? "/connect" : "/capture" };
}

export const WEB_CONSOLE: ConsoleModel = { tone: "neutral", status: "iPhone", detail: "Add transactions from your iPhone.", action: "Set up", cta: true, route: IOS_ROUTE };
