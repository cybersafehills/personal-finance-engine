import type { BadgeVariant } from "@/components/ds";
import { getMessages, messagesFor } from "@/i18n/messages";

import type { CaptureHealthState } from "./capture";

// How each native health state is shown. Labels follow the app's customer
// vocabulary ("connected phone", never "listener" or "credential").

export type HealthDisplay = {
  label: string;
  variant: BadgeVariant;
  /** What the user should do next, if anything. */
  action: "connect" | "allow_access" | "reconnect" | "none";
};

const DISPLAY: Record<CaptureHealthState, Omit<HealthDisplay, "label">> = {
  setup_required: { variant: "neutral", action: "connect" },
  permission_required: { variant: "attention", action: "allow_access" },
  active: { variant: "positive", action: "none" },
  degraded: { variant: "attention", action: "none" },
  reauthentication_required: { variant: "attention", action: "reconnect" },
  send_failed_permanent: { variant: "attention", action: "none" },
};

export function healthDisplay(state: CaptureHealthState): HealthDisplay {
  return { label: getMessages().connect.capture.health[state], ...DISPLAY[state] };
}

/** The engine writes its explanation in English; known sentences are said in the chosen language. */
export function healthDetail(detail: string): string {
  const english = messagesFor("en").connect.capture.detail;
  const words = getMessages().connect.capture.detail;
  for (const key of ["setup_required", "permission_required", "reauthentication_required", "active"] as const) {
    if (english[key] === detail) return words[key];
  }
  const n = Number(/^\d+/.exec(detail)?.[0]);
  for (const key of ["undelivered", "waiting"] as const) {
    if (english[key](n) === detail) return words[key](n);
  }
  return detail;
}

/** "Just now", "5 minutes ago", "3 hours ago", "2 days ago", or "Never". */
export function formatLastSuccess(lastSuccessAtMs: number, nowMs: number): string {
  const words = getMessages().connect.capture;
  if (lastSuccessAtMs <= 0) return words.never;
  const minutes = Math.floor(Math.max(0, nowMs - lastSuccessAtMs) / 60_000);
  if (minutes < 1) return words.justNow;
  if (minutes < 60) return words.minutesAgo(minutes);
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return words.hoursAgo(hours);
  return words.daysAgo(Math.floor(hours / 24));
}
