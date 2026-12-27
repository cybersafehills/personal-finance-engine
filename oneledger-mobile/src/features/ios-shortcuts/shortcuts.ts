// The iPhone path (ADR 0019 §9). iOS does not let an app observe other
// apps' notifications, so on iPhone OneLedger records MoMo messages through
// one Apple Shortcut ("OneLedger Capture") plus a Messages automation the
// user turns on. Setup is three steps: add, check, turn on.
// Spec: docs/oneledger-capture-shortcut.md. The name must match exactly; the
// run URL and the automation refer to the shortcut by name.

import { getMessages } from "@/i18n/messages";
import type { ShortcutOutcome } from "./shortcut-return";

export const CAPTURE_SHORTCUT_NAME = "OneLedger Capture";

/**
 * Runs the Shortcut with `input`. encodeURIComponent encodes spaces as %20,
 * never "+": the Shortcuts URL scheme treats "+" literally and reports "the
 * file doesn't exist". With `returnTo`, uses Apple's x-callback-url form so
 * Shortcuts brings the person back whether the run succeeds, fails or is
 * cancelled, and says which. Coming back is not proof: the app still asks the
 * server.
 */
export function runShortcutUrl(input: string, returnTo?: Record<ShortcutOutcome, string>): string {
  const query = [
    `name=${encodeURIComponent(CAPTURE_SHORTCUT_NAME)}`,
    "input=text",
    `text=${encodeURIComponent(input)}`,
  ];
  if (!returnTo) return `shortcuts://run-shortcut?${query.join("&")}`;
  query.push(
    `x-success=${encodeURIComponent(returnTo.done)}`,
    `x-cancel=${encodeURIComponent(returnTo.cancelled)}`,
    `x-error=${encodeURIComponent(returnTo.failed)}`,
  );
  return `shortcuts://x-callback-url/run-shortcut?${query.join("&")}`;
}

/** Explicit test input avoids treating an empty Text output as a message. */
export const CAPTURE_TEST_INPUT = "oneledger:test";

/** Opens the Shortcuts app wherever it was left (iPhones whose steps are only written). */
export const SHORTCUTS_APP_URL = "shortcuts://";

/**
 * Opens Shortcuts at its Automation list: on iOS 27 the built-in automation is
 * one plain switch there, on iOS 26 and 18 it is where one is made by hand. Apple does
 * not document this link: it was seen working on the iOS 27.2, 26.5
 * and 18.6 simulators, not yet on an iPhone.
 */
export const AUTOMATIONS_URL = "shortcuts://automations";

/**
 * Opens OneLedger Capture's own page in Shortcuts (Apple's documented
 * open-shortcut action). iOS 27 can show a description first, with the
 * automation behind Edit.
 */
export const OPEN_CAPTURE_SHORTCUT_URL = `shortcuts://open-shortcut?name=${encodeURIComponent(CAPTURE_SHORTCUT_NAME)}`;

/**
 * The first iOS release known to carry a Messages automation inside a shared
 * shortcut. Seen working on one iPhone running iOS 27; earlier releases keep
 * automations apart from shortcuts, so they get the hand-made steps instead.
 */
export const BUILT_IN_AUTOMATION_MIN_IOS = 27;

/** `version` is React Native's Platform.Version (a string like "27.0" on iOS). Unknown (a browser preview) counts as supported. */
export function builtInAutomationSupported(version: string | number | undefined): boolean {
  const major = Number.parseInt(String(version), 10);
  return Number.isFinite(major) ? major >= BUILT_IN_AUTOMATION_MIN_IOS : true;
}

/** The releases whose hand-made steps are acted out, copied from 26.5 and 18.6. The others were never seen and keep written steps. */
export function drawnHandMade(version: string | number | undefined): 26 | 18 | null {
  const major = Number.parseInt(String(version), 10);
  return major === 26 || major === 18 ? major : null;
}

export type IosGuideStep = "add" | "check" | "turnOn";

/** The title is read when drawn, so it follows the chosen language. */
const guideStep = (key: IosGuideStep) => ({
  key,
  get title() {
    return getMessages().connect.iphone.steps[key];
  },
});

export const IOS_GUIDE_STEPS: { key: IosGuideStep; title: string }[] = [guideStep("add"), guideStep("check"), guideStep("turnOn")];

export function iosGuideStepNumber(step: IosGuideStep): number {
  return IOS_GUIDE_STEPS.findIndex((s) => s.key === step) + 1;
}

/**
 * Building the Messages automation by hand, for a shortcut release that does
 * not ship with it. Bold marks the exact controls in Apple's screens.
 */
export function automationSteps(iosMajorVersion: number): string[] {
  const words = getMessages().connect.iphone;
  return [...(iosMajorVersion >= 27 ? words.automationNew : words.automationOld)];
}

export type PairingStatus = "pending" | "consumed" | "expired" | "cancelled";

/**
 * Where a pairing session stands. A session past its expiry is treated as
 * expired even if the server's sweep has not marked it yet (the server
 * re-checks on redemption regardless).
 */
export function connectPhase(
  status: PairingStatus | null,
  expiresAtIso: string | null,
  nowMs: number,
): "waiting" | "connected" | "expired" {
  if (status === "consumed") return "connected";
  if (status === "expired" || status === "cancelled") return "expired";
  if (expiresAtIso && new Date(expiresAtIso).getTime() <= nowMs) return "expired";
  return "waiting";
}
