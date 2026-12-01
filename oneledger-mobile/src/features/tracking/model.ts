import type { CaptureHealth } from "@/features/capture/capture";
import { healthDisplay } from "@/features/capture/health-display";
import { iosHealthDisplay, iosHealthState, type IosDeviceStatus } from "@/features/ios-shortcuts/ios-health";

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
  /** The button. */
  action: string;
  route: "/shortcuts" | "/connect" | "/capture";
};

const IOS_ROUTE = "/shortcuts" as const;

export const CHECKING: ConsoleModel = { tone: "neutral", status: "Checking…", detail: "Looking at your connection.", action: "Open", route: IOS_ROUTE };

export function iosConsoleModel(
  data: { device: IosDeviceStatus | null; finished: boolean; now: number } | null,
  failed: boolean,
): ConsoleModel {
  if (failed) return { tone: "attention", status: "Can’t check", detail: "Status unavailable. Open to look at the steps.", action: "Open", route: IOS_ROUTE };
  if (!data) return CHECKING;
  const { device, finished, now } = data;
  if (!device) {
    return { tone: "neutral", status: "Not set up", detail: "Add your mobile money transactions automatically. Three short steps.", action: "Set up", route: IOS_ROUTE };
  }
  if (device.status === "active" && !finished) {
    return { tone: "attention", status: "Almost done", detail: "One last step: turn on the automation.", action: "Finish setup", route: IOS_ROUTE };
  }
  const display = iosHealthDisplay(device, now);
  switch (iosHealthState(device, now)) {
    case "working":
      return { tone: "positive", status: "On", detail: display.detail, action: "View", route: IOS_ROUTE };
    case "waiting":
      return { tone: "neutral", status: "On", detail: "Waiting for your first mobile money message.", action: "View", route: IOS_ROUTE };
    case "quiet":
      return { tone: "attention", status: "Quiet", detail: display.detail, action: "Check it", route: IOS_ROUTE };
    case "disconnected":
      return { tone: "attention", status: "Off", detail: display.detail, action: "Set up again", route: IOS_ROUTE };
  }
}

export function androidConsoleModel(health: Pick<CaptureHealth, "state"> | null, failed: boolean): ConsoleModel {
  if (failed) return { tone: "attention", status: "Can’t check", detail: "Status unavailable. Open to look again.", action: "Open", route: "/capture" };
  if (!health) return { ...CHECKING, route: "/capture" };
  const display = healthDisplay(health.state);
  const needsAction = display.action !== "none";
  const action = display.action === "allow_access" ? "Fix this" : display.action === "reconnect" ? "Connect again" : needsAction ? "Set up" : "View";
  const detail = health.state === "setup_required"
    ? "Add your mobile money transactions automatically."
    : display.action === "allow_access" ? "OneLedger needs permission to read money messages."
    : display.action === "reconnect" ? "This phone was disconnected from OneLedger."
    : display.variant === "positive" ? "New transactions are added automatically."
    : "Open to see what needs attention.";
  return { tone: display.variant === "positive" ? "positive" : needsAction || display.variant === "attention" ? "attention" : "neutral", status: needsAction && health.state === "setup_required" ? "Not set up" : display.label, detail, action, route: needsAction ? "/connect" : "/capture" };
}

export const WEB_CONSOLE: ConsoleModel = { tone: "neutral", status: "iPhone", detail: "Add mobile money transactions automatically from your iPhone.", action: "Set up on iPhone", route: IOS_ROUTE };
