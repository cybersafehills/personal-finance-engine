import { endGreeting } from "@/features/brand/signin-greeting";
import { closeWidget } from "@/features/budget-widget/native";
import { disconnectDevice } from "@/features/capture/capture";
import { clearDraft } from "@/features/growth/draft";
import { clearPendingCheck } from "@/features/ios-shortcuts/store";
import { takeAfterSetupRoute } from "@/features/onboarding/after-setup";
import { clearNativeActions } from "@/features/native-actions/routes";
import { clearSavedCodes } from "@/features/pay/saved-codes";
import { clearShownNotifications, releasePushToken } from "@/features/push/push";
import { flushPushRevocations } from "@/features/push/push-revocation";
import { clearSenderPhotos } from "@/features/transfer-photos/cache";

/**
 * Everything this phone remembers about the account that just left, so the next
 * person to sign in (or the same person on another account) starts clean.
 *
 * Runs on an explicit sign-out AND when the server ends the session (revoked
 * or expired refresh token), which never passes through the sign-out button.
 * Per-user stores keyed by user id (guides, privacy, Spaces, insights cache)
 * are isolated by key and are not touched here. The offline database is removed
 * by ./offline-data, which asks first when unsent entries would be lost.
 * Device-level choices (theme, motion, app lock, welcome seen) are kept.
 * Automatic Tracking on Android is disconnected: its key and the messages still
 * waiting on the phone belong to the account that left, and the reader runs
 * without the app, so it would otherwise keep adding to that account.
 * Never throws: each step is independent and best effort.
 */
export async function clearLocalUserState(): Promise<void> {
  endGreeting();
  clearSenderPhotos();
  takeAfterSetupRoute();
  clearNativeActions();
  closeWidget();
  await Promise.allSettled([disconnectDevice(), clearDraft(), clearSavedCodes(), clearPendingCheck(), releasePushToken(), clearShownNotifications()]);
  // Not awaited: a dead connection must not hold up sign-out. Retried until it works.
  void flushPushRevocations();
}
