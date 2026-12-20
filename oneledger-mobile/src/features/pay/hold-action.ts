import type { PayConfig } from "./types";
import { getMessages } from "@/i18n/messages";

// What holding the centre Pay button does. A tap always opens the Pay sheet; a
// hold (after a delay the user picks) jumps straight to one action. The default
// is Scan to pay. Pure: the screen, the button and the tests all use this.

export type HoldActionId = "scan" | "request" | "person" | "merchant" | "ussd" | "my_banks" | "sheet";

export type HoldTarget =
  | { pathname: "/scan" | "/request-new" | "/ussd" | "/my-banks" }
  | { pathname: "/pay-new"; params: { type: "pay_person" | "pay_merchant" } };

/** Words are read when drawn, so they follow the chosen language. */
function action(id: HoldActionId, target: HoldTarget | null, needs: keyof PayConfig | null): HoldActionDef {
  return {
    id,
    target,
    needs,
    get label() {
      return getMessages().pay.hold.actions[id].label;
    },
    get description() {
      return getMessages().pay.hold.actions[id].description;
    },
  };
}

type HoldActionDef = {
  id: HoldActionId;
  label: string;
  description: string;
  /** Where it goes; null means "just open the Pay sheet, as a tap does". */
  target: HoldTarget | null;
  /** The server flag that must be on for this account. */
  needs: keyof PayConfig | null;
};

export const HOLD_ACTIONS: readonly HoldActionDef[] = [
  action("scan", { pathname: "/scan" }, "scanToPay"),
  action("request", { pathname: "/request-new" }, "paymentRequests"),
  action("person", { pathname: "/pay-new", params: { type: "pay_person" } }, "assistedPay"),
  action("merchant", { pathname: "/pay-new", params: { type: "pay_merchant" } }, "assistedPay"),
  action("my_banks", { pathname: "/my-banks" }, "ussdDirectory"),
  action("ussd", { pathname: "/ussd" }, "ussdDirectory"),
  action("sheet", null, null),
];

/** How long the button must be held, in milliseconds. */
export const HOLD_DURATIONS: readonly { ms: number; label: string }[] = ([300, 500, 800, 1000, 1500] as const).map((ms) => ({
  ms,
  get label() {
    return getMessages().pay.hold.durations[ms];
  },
}));

export type HoldPrefs = { action: HoldActionId; durationMs: number };

export const DEFAULT_HOLD_PREFS: HoldPrefs = { action: "scan", durationMs: 500 };

/** Whatever was stored (possibly old, hand-edited or corrupt) becomes a valid setting. */
export function normalizeHoldPrefs(raw: unknown): HoldPrefs {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const action = HOLD_ACTIONS.some((a) => a.id === r.action) ? (r.action as HoldActionId) : DEFAULT_HOLD_PREFS.action;
  const durationMs = HOLD_DURATIONS.some((d) => d.ms === r.durationMs) ? (r.durationMs as number) : DEFAULT_HOLD_PREFS.durationMs;
  return { action, durationMs };
}

export function holdActionAvailable(id: HoldActionId, config: Partial<PayConfig> | null): boolean {
  const def = HOLD_ACTIONS.find((a) => a.id === id);
  if (!def) return false;
  return def.needs === null || config?.[def.needs] === true;
}

/**
 * Where a hold goes, or null to open the Pay sheet like a tap. A chosen action
 * that is not on for this account falls back to the sheet: never a hold that
 * leads to a screen the account cannot use.
 */
export function resolveHoldTarget(prefs: HoldPrefs, config: Partial<PayConfig> | null): HoldTarget | null {
  const def = HOLD_ACTIONS.find((a) => a.id === prefs.action);
  if (!def || !def.target) return null;
  return holdActionAvailable(def.id, config) ? def.target : null;
}

export function holdHint(prefs: HoldPrefs, config: Partial<PayConfig> | null): string {
  const def = HOLD_ACTIONS.find((a) => a.id === prefs.action);
  const words = getMessages().pay.hold;
  return def && resolveHoldTarget(prefs, config) ? words.hint(def.id, def.label) : words.idleHint;
}
