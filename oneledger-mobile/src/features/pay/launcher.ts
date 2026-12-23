import type { DirectoryCategory } from "@/features/ussd/types";

import type { UtilityOffer } from "@/features/utilities/model";

import type { PayConfig } from "./types";
import { getMessages } from "@/i18n/messages";

// What the Pay sheet offers, mirroring the web's launcher
// (web/components/pay/PayLauncher.tsx). Person and merchant payments are
// prepared in the app, and so are airtime and electricity where the server does
// (config.utilityPayments). Otherwise, and for government services, a tile opens
// the in-app USSD directory on the matching category: the verified codes the app
// can show (and fill in) natively.
// One tap never executes a payment.

export type LauncherAction =
  | { id: "pay_person" | "pay_merchant"; label: string; kind: "native" }
  | { id: "ekash"; label: string; kind: "ekash" }
  | {
      id: "buy_electricity" | "buy_airtime" | "government";
      label: string;
      kind: "directory";
      /** The directory category this opens on. */
      category: DirectoryCategory;
      /** Used when the directory is off for this account: the web page that does the same job. */
      webPath: string;
    };

/** The label is read when drawn, so it follows the chosen language. */
function named<T extends object>(id: LauncherAction["id"], rest: T): T & { label: string } {
  return Object.defineProperty(rest, "label", { enumerable: true, get: () => getMessages().pay.launcher[id] }) as T & { label: string };
}

export const LAUNCHER_ACTIONS: readonly LauncherAction[] = [
  named("pay_person", { id: "pay_person" as const, kind: "native" as const }),
  named("pay_merchant", { id: "pay_merchant" as const, kind: "native" as const }),
  named("buy_electricity", { id: "buy_electricity" as const, kind: "directory" as const, category: "utilities" as const, webPath: "/pay/new/buy_electricity" }),
  named("buy_airtime", { id: "buy_airtime" as const, kind: "directory" as const, category: "airtime_data" as const, webPath: "/pay/new/buy_airtime" }),
  named("government", { id: "government" as const, kind: "directory" as const, category: "government" as const, webPath: "/pay/new/government" }),
  // The eKash transfer (*182*1*2*<receiver>*<amount>#): built in the app and opened in the dialer, like the directory codes.
  named("ekash", { id: "ekash" as const, kind: "ekash" as const }),
];

export const LAUNCHER_LINKS = {
  ussd: {
    get label() {
      return getMessages().pay.launcher.ussd;
    },
    path: "/pay/ussd",
  },
} as const;

/** The centre button is shown only where Pay is on. Any doubt hides it: never a button that does nothing. */
export function showPayButton(config: { ok: boolean } & Partial<PayConfig>): boolean {
  return config.ok && config.pay === true;
}

/** Whether the utilities are paid on the app's own pages, rather than on the web. */
export function utilitiesInApp(config: Partial<PayConfig>): boolean {
  return opensInApp(config) || (config.utilityPayments === true && config.assistedPay === true);
}

/** The way in to Utilities: gone only when it is known that nothing can be paid and no number is saved. */
export function showUtilities(config: Partial<PayConfig>, offer?: UtilityOffer): boolean {
  return opensInApp(config) && offer?.any !== false;
}

/**
 * The prepare-here actions work only where assisted pay is on; the directory tiles and eKash (which only builds a code)
 * are always offered, except electricity when it is known to have no code and no saved meter.
 */
export function actionAvailableHere(action: LauncherAction, config: Partial<PayConfig>, offer?: UtilityOffer): boolean {
  if (action.id === "buy_electricity" && offer?.electricity === false && utilitiesInApp(config)) return false;
  return action.kind === "directory" || action.kind === "ekash" || config.assistedPay === true;
}

/** Whether a directory tile opens the in-app directory (true) or falls back to the web page (false). */
export function opensInApp(config: Partial<PayConfig>): boolean {
  return config.ussdDirectory === true;
}
