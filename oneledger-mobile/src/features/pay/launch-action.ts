import * as Linking from "expo-linking";
import { router } from "expo-router";

import { config as appConfig } from "@/lib/config";

import { actionAvailableHere, opensInApp, type LauncherAction } from "./launcher";
import type { PayConfig } from "./types";

/**
 * Open one launcher action: the same destinations the Pay sheet uses. Checked
 * against the live Pay config on every call, so a stale favourite or shortcut
 * can never reach a service that is switched off. Only ever navigates - the
 * destination screen still asks for every detail and the person's own
 * confirmation; nothing is paid from here.
 */
export function launchPayAction(action: LauncherAction, config: Partial<PayConfig>): boolean {
  if (!actionAvailableHere(action, config)) return false;
  if (action.kind === "native") {
    router.push({ pathname: "/pay-new", params: { type: action.id } });
  } else if (action.kind === "ekash") {
    router.push("/ekash");
  } else if (action.id === "government") {
    // Its own page: Irembo bills and the services, which need nothing from the server.
    router.push("/government");
  } else if (action.id === "buy_electricity" && opensInApp(config)) {
    // Works from the published codes, and keeps the meter where there is none yet.
    router.push({ pathname: "/pay-utility", params: { type: action.id } });
  } else if (config.utilityPayments === true && config.assistedPay === true) {
    router.push({ pathname: "/pay-utility", params: { type: action.id } });
  } else if (opensInApp(config)) {
    router.push({ pathname: "/ussd", params: { category: action.category, title: action.label } });
  } else {
    void Linking.openURL(`${appConfig.apiBaseUrl}${action.webPath}`);
  }
  return true;
}
