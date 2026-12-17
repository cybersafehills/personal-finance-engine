import Constants from "expo-constants";
import * as Crypto from "expo-crypto";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import { supabase } from "@/api/supabase";
import { deviceStore } from "@/lib/device-store";

import { isExpoPushToken } from "./push-routing";
import { flushPushRevocations, queuePushRevocation, withUnconfirmedRegistration } from "./push-revocation";
import { pushFailureMessage } from "./push-errors";

// Push notifications (ADR 0019 section 8). The phone registers an Expo push
// token against the signed-in user; the server then pushes that user's
// unread in-app notifications to it. Permission is asked only when the
// user turns notifications on, never at launch.

const TOKEN_KEY = "push.token";
// Which account turned alerts on for this install. A token left behind by a
// forced sign-out must never switch alerts on for the next person.
const OWNER_KEY = "push.owner";
// Made on this phone at registration; the server keeps only its hash. It lets the phone
// remove its own registration later, with no session (see push-revocation.ts).
const SECRET_KEY = "push.secret";

export type ActionResult = { ok: true } | { ok: false; message: string };

/**
 * Whether this build offers phone alerts. Off until the whole chain works (APNs / FCM
 * credentials, the sender switched on and scheduled: docs/mobile-push.md), so the app never
 * shows a switch that cannot deliver. Set EXPO_PUBLIC_PUSH_ENABLED=true in the build then.
 */
export const pushOffered = process.env.EXPO_PUBLIC_PUSH_ENABLED === "true";

/** Real phones only: simulators, emulators and the web preview can't receive pushes. */
export const pushSupported = Platform.OS !== "web" && Device.isDevice;

async function currentUserId(): Promise<string | null> {
  if (!supabase) return null;
  try {
    const { data } = await supabase.auth.getSession();
    return data.session?.user.id ?? null;
  } catch {
    return null;
  }
}

/**
 * Whether alerts are on for the signed-in person on this install: a token is
 * registered for them AND the phone still allows notifications (turning them
 * off in the phone's settings must not leave the switch showing "on").
 */
export async function isPushEnabled(): Promise<boolean> {
  const token = await deviceStore.get(TOKEN_KEY);
  if (token === null) return false;
  const owner = await deviceStore.get(OWNER_KEY);
  // No owner recorded: a token saved by an earlier version, adopted by whoever is signed in.
  if (owner !== null && owner !== (await currentUserId())) return false;
  if (!pushSupported) return true;
  try {
    return (await Notifications.getPermissionsAsync()).status === "granted";
  } catch {
    return true;
  }
}

async function remember(token: string, secret: string): Promise<void> {
  await deviceStore.set(TOKEN_KEY, token);
  await deviceStore.set(SECRET_KEY, secret);
  const owner = await currentUserId();
  if (owner) await deviceStore.set(OWNER_KEY, owner);
}

function newSecret(): string {
  return Array.from(Crypto.getRandomBytes(32), (b) => b.toString(16).padStart(2, "0")).join("");
}

function projectId(): string | null {
  const id =
    Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  return typeof id === "string" && id ? id : null;
}

async function register(token: string, secret: string): Promise<boolean> {
  const client = supabase;
  if (!client) return false;
  // Noted first: if the answer is lost, or the app dies before remembering the token,
  // the registration is removed again instead of outliving this account's session.
  return withUnconfirmedRegistration({ token, secret }, async () => {
    const { error } = await client.rpc("register_push_device", {
      p_token: token,
      p_platform: Platform.OS === "ios" ? "ios" : "android",
      p_revoke_secret: secret,
    });
    if (error) return false;
    await remember(token, secret);
    return true;
  });
}

/** Asks for permission, gets this install's token and registers it. */
export async function enablePush(): Promise<ActionResult> {
  if (!pushSupported) {
    return { ok: false, message: "Notifications need a real phone." };
  }
  const id = projectId();
  if (!id) {
    return {
      ok: false,
      message: "Notifications aren't set up in this version of the app yet.",
    };
  }

  try {
    if (Platform.OS === "android") {
      // Android shows nothing without a channel; this is also the name the
      // user sees in system settings.
      await Notifications.setNotificationChannelAsync("default", {
        name: "OneLedger updates",
        // Exported through an `export *` the lint resolver can't follow;
        // TypeScript resolves and type-checks it.
        // eslint-disable-next-line import/namespace
        importance: Notifications.AndroidImportance.DEFAULT,
      });
    }

    let { status } = await Notifications.getPermissionsAsync();
    if (status !== "granted") {
      ({ status } = await Notifications.requestPermissionsAsync());
    }
    if (status !== "granted") {
      return {
        ok: false,
        message:
          "Notifications are blocked for OneLedger. Allow them in your phone's settings, then try again.",
      };
    }

    const { data: token } = await Notifications.getExpoPushTokenAsync({
      projectId: id,
    });
    if (!isExpoPushToken(token) || !(await register(token, newSecret()))) {
      return { ok: false, message: "Couldn't turn notifications on. Try again." };
    }
    return { ok: true };
  } catch (error) {
    return { ok: false, message: pushFailureMessage(error) };
  }
}

/**
 * Stops alerts on this install. Works offline and after the session is gone:
 *   1. the phone stops accepting remote notifications (iOS does this without a network);
 *   2. the server registration is queued for removal, which needs no session;
 *   3. the local record is dropped, so the next person never inherits it.
 * Never throws. Does not wait for the server: `flushPushRevocations` does that part and is
 * retried at launch, on return to the app and when the connection comes back.
 */
export async function releasePushToken(): Promise<void> {
  if (pushSupported) {
    try { await Notifications.unregisterForNotificationsAsync(); } catch { /* the server removal below still happens */ }
  }
  const [token, secret] = await Promise.all([
    deviceStore.get(TOKEN_KEY).catch(() => null),
    deviceStore.get(SECRET_KEY).catch(() => null),
  ]);
  if (token && secret) await queuePushRevocation({ token, secret });
  else if (token && supabase) {
    // Registered by an earlier version, which kept no secret: only the session can remove it.
    await Promise.allSettled([supabase.rpc("unregister_push_device", { p_token: token })]);
  }
  await Promise.allSettled([TOKEN_KEY, OWNER_KEY, SECRET_KEY].map((key) => deviceStore.remove(key)));
}

/** On sign-out: alerts already on the lock screen belong to the person who left. */
export async function clearShownNotifications(): Promise<void> {
  if (!pushSupported) return;
  try { await Notifications.dismissAllNotificationsAsync(); } catch { /* best effort */ }
}

/** Turns alerts off here and tries to tell the server now. Never throws. */
export async function disablePush(): Promise<void> {
  await releasePushToken();
  await flushPushRevocations();
}

/**
 * On launch: if notifications are on, re-register so the server knows the
 * token is alive (and to pick up a rotated token). Silent; never prompts.
 */
export async function refreshPushRegistration(): Promise<void> {
  if (!pushSupported) return;
  const stored = await deviceStore.get(TOKEN_KEY).catch(() => null);
  if (stored === null) return;
  const userId = await currentUserId();
  const owner = await deviceStore.get(OWNER_KEY).catch(() => null);
  // Left over from someone else's session: do not register it for this account.
  if (!userId || (owner !== null && owner !== userId)) return;
  const id = projectId();
  if (!id) return;
  try {
    const { status } = await Notifications.getPermissionsAsync();
    if (status !== "granted") return;
    const { data: token } = await Notifications.getExpoPushTokenAsync({
      projectId: id,
    });
    if (!isExpoPushToken(token)) return;
    const oldSecret = await deviceStore.get(SECRET_KEY).catch(() => null);
    if (!(await register(token, newSecret()))) return;
    // The token rotated: drop the old one so the server stops sending to it.
    if (stored !== token) {
      if (oldSecret) {
        await queuePushRevocation({ token: stored, secret: oldSecret });
        await flushPushRevocations();
      } else if (supabase) await supabase.rpc("unregister_push_device", { p_token: stored });
    }
  } catch {
    // Try again next launch.
  }
}
