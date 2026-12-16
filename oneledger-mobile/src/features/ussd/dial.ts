import * as Linking from "expo-linking";

import { buildTelHref } from "./capability";
import { recordDialerUsage } from "./queries";

/**
 * Open the phone's dialer with a finished code. Call it only from the user's own
 * tap: they still press call, and enter any PIN in their provider's prompt.
 * Resolves false when the dialer couldn't be opened. An opened dialer says
 * nothing about whether a payment happened.
 */
export async function openDialer(code: string, serviceCodeId: string): Promise<boolean> {
  try {
    await Linking.openURL(buildTelHref(code));
  } catch {
    return false;
  }
  void recordDialerUsage(serviceCodeId).catch(() => undefined);
  return true;
}
