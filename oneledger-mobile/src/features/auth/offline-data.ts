import { Alert } from "react-native";

import { getMessages } from "@/i18n/messages";
import { deviceStore } from "@/lib/device-store";

// What happens to the encrypted offline database when its owner leaves this phone.
// The database code is loaded only when needed, so sign-in screens don't pull in SQLite.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const database = () => require("@/offline/expo-db") as typeof import("@/offline/expo-db");

const DELETION_KEY = "ol.account.deletion";

/** Unsent entries on this phone, or null when they can't be counted. */
export async function unsentEntries(userId: string): Promise<number | null> {
  try {
    return await database().countUnsent(userId);
  } catch {
    return null;
  }
}

/** Asks before unsent entries are lost. */
export function confirmLosing(count: number): Promise<boolean> {
  const t = getMessages().account.session;
  return new Promise((resolve) => Alert.alert(t.unsentTitle, t.unsentBody(count), [
    { text: t.unsentStay, style: "cancel", onPress: () => resolve(false) },
    { text: t.unsentLeave, style: "destructive", onPress: () => resolve(true) },
  ], { cancelable: true, onDismiss: () => resolve(false) }));
}

/** Removes the offline copy, unless more than `losing` unsent entries would be lost. Never throws. */
export async function removeOfflineData(userId: string, losing: number): Promise<void> {
  try {
    await database().destroyUserDatabase(userId, losing);
  } catch {
    // Unreadable or busy: kept, still encrypted.
  }
}

/** Remembers when this account will be erased, so its data can leave this phone with it. */
export async function rememberDeletion(userId: string, scheduledFor: string | null): Promise<void> {
  try {
    if (scheduledFor) await deviceStore.set(DELETION_KEY, JSON.stringify({ userId, scheduledFor }));
    else await deviceStore.remove(DELETION_KEY);
  } catch {
    // Then the ordinary rule applies: the copy goes unless entries are waiting.
  }
}

/**
 * The server ended the session, so nobody can be asked. Unsent entries are kept, encrypted, for
 * when the person signs in again.
 */
export async function removeAfterServerSignOut(userId: string): Promise<void> {
  let erased = false;
  try {
    const plan = JSON.parse((await deviceStore.get(DELETION_KEY)) ?? "null") as { userId?: string; scheduledFor?: string } | null;
    erased = plan?.userId === userId && Date.parse(plan.scheduledFor ?? "") <= Date.now();
    if (erased) await deviceStore.remove(DELETION_KEY);
  } catch {
    // Unknown: keep unsent entries.
  }
  // Unsent entries are kept even then. The date is only what this phone last saw: a deletion
  // cancelled on the website would otherwise cost the person entries that exist nowhere else.
  void erased;
  await removeOfflineData(userId, 0);
}
