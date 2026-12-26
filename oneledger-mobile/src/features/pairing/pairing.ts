import { bearerGet } from "@/api/bearer";
import * as Crypto from "expo-crypto";

import { supabase } from "@/api/supabase";
import { getMessages } from "@/i18n/messages";
import { captureIsDemo, pairDevice } from "@/features/capture/capture";
import type { IosDeviceStatus } from "@/features/ios-shortcuts/ios-health";

import {
  connectorKeyForProvider,
  generatePairingToken,
  startPairingErrorMessage,
} from "./pairing-token";

// Connecting this phone, from inside the app. Because the user is already
// signed in here, there is no code to type or scan: the app creates the
// one-time pairing session itself (the same database function the web
// wizard calls, which enforces "workspace owner only"), then hands the
// token straight to the native engine, which redeems it and keeps the
// resulting device secret. The token lives only in memory for that moment.

export type PairableAccount = {
  id: string;
  name: string;
  provider: string;
  workspaceId: string;
};

export type ActionResult = { ok: true } | { ok: false; message: string };

const notConfigured = () => getMessages().common.notConnected;

/** Active RWF MTN MoMo accounts the signed-in user can see (RLS-scoped). */
export async function listPairableAccounts(): Promise<
  { ok: true; accounts: PairableAccount[] } | { ok: false; message: string }
> {
  if (!supabase) return { ok: false, message: notConfigured() };
  const { data, error } = await supabase
    .from("accounts")
    .select("id, name, provider, workspace_id, is_primary, created_at")
    .eq("is_active", true)
    .is("archived_at", null)
    // Only MoMo is recognised on the phone today (see ProviderMatchers).
    .eq("provider", "mtn_momo")
    .eq("currency", "RWF")
    .order("is_primary", { ascending: false })
    .order("created_at", { ascending: true });

  if (error) {
    return { ok: false, message: getMessages().connect.account.loadFailed };
  }
  return {
    ok: true,
    accounts: (data ?? []).map((row) => ({
      id: row.id as string,
      name: row.name as string,
      provider: row.provider as string,
      workspaceId: row.workspace_id as string,
    })),
  };
}

export type StartedPairing = {
  /** The one-time code. Hold in memory only; never store or log it. */
  token: string;
  sessionId: string;
  /** Mirrors the server's 10-minute lifetime; for the countdown only. */
  expiresAtIso: string;
};

/**
 * Creates a one-time pairing session for `account` (the same database
 * function the web wizard calls; it enforces "workspace owner only").
 */
export async function startPairingSession(
  account: PairableAccount,
): Promise<({ ok: true } & StartedPairing) | { ok: false; message: string }> {
  if (!supabase) return { ok: false, message: notConfigured() };

  const { token, prefix } = generatePairingToken((n) =>
    Crypto.getRandomBytes(n),
  );
  const tokenHash = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    token,
    { encoding: Crypto.CryptoEncoding.HEX },
  );

  const { data, error } = await supabase
    .rpc("create_device_pairing_session", {
      p_connector_key: connectorKeyForProvider(account.provider),
      p_provider: account.provider,
      p_home_workspace_id: account.workspaceId,
      p_label: account.name.slice(0, 80) || "Phone",
      p_token_hash: tokenHash,
      p_token_prefix: prefix,
      p_intended_account_id: account.id,
      p_connector_installation_id: null,
    })
    .maybeSingle();

  if (error || !data) {
    return { ok: false, message: startPairingErrorMessage(error?.message ?? "") };
  }
  return {
    ok: true,
    token,
    sessionId: String(data),
    expiresAtIso: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
  };
}

export type PairingSessionStatus = {
  status: "pending" | "consumed" | "expired" | "cancelled";
  /** The phone credential created when the code was redeemed. */
  deviceCredentialId: string | null;
};

/** Read-only poll; RLS limits it to the caller's own sessions. */
export async function getPairingSessionStatus(
  sessionId: string,
): Promise<PairingSessionStatus | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("pairing_sessions")
    .select("status, consumed_device_credential_id")
    .eq("id", sessionId)
    .maybeSingle();
  if (error || !data) return null;
  return {
    status: data.status as PairingSessionStatus["status"],
    deviceCredentialId: (data.consumed_device_credential_id as string | null) ?? null,
  };
}

/** When OneLedger last heard from a connected phone, or null if never. */
export async function getDeviceLastUsedAt(
  deviceCredentialId: string,
): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase
    .from("device_credentials")
    .select("last_used_at")
    .eq("id", deviceCredentialId)
    .maybeSingle();
  return (data?.last_used_at as string | null) ?? null;
}

/**
 * Status of one device credential: what the iPhone health view needs. Null
 * when it is missing (deleted, or not this user's). Read errors throw so a
 * temporary outage is never presented as a new, unconfigured phone.
 */
export async function getDeviceStatus(
  deviceCredentialId: string,
): Promise<IosDeviceStatus | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("device_credentials")
    .select("status, created_at, last_used_at")
    .eq("id", deviceCredentialId)
    .maybeSingle();
  if (error) throw new Error("Could not check this phone's connection");
  if (!data) return null;
  const status = data.status as string;
  if (status !== "active" && status !== "paused" && status !== "revoked") return null;
  return {
    status,
    createdAtIso: data.created_at as string,
    lastUsedAtIso: (data.last_used_at as string | null) ?? null,
  };
}

/**
 * Turns off the key this iPhone's Shortcut holds; false when that could not be
 * confirmed. The server's rotation revokes it for good and puts a key nobody
 * holds in its place: only a hash made here, whose secret never existed. The
 * connection must keep that slot, because pairing again replaces the active key.
 * After revoke_connector_installation a new pairing would get a key that the
 * capture endpoint always refuses.
 */
export async function disconnectIphone(deviceCredentialId: string): Promise<boolean> {
  if (!supabase) return false;
  const hash = Array.from(Crypto.getRandomBytes(32), (b) => b.toString(16).padStart(2, "0")).join("");
  const { error } = await supabase.rpc("rotate_device_credential", {
    p_device_credential_id: deviceCredentialId,
    p_credential_hash: hash,
    p_credential_prefix: "pfe_none",
  });
  if (!error) return true;
  // Already turned off, here or on the web.
  const device = await getDeviceStatus(deviceCredentialId).catch(() => undefined);
  return device?.status === "revoked";
}

/** Creates a pairing session for `account` and redeems it on this phone. */
export async function connectThisPhone(
  account: PairableAccount,
): Promise<ActionResult> {
  if (!supabase) return { ok: false, message: notConfigured() };

  // The browser preview's demo engine must not create a real pairing
  // session on the server for a phone that does not exist.
  if (captureIsDemo) return pairDevice("demo");

  const started = await startPairingSession(account);
  if (!started.ok) return started;
  return pairDevice(started.token);
}

export type ShortcutDeliveryStatus = { testAt: string | null; captureAt: string | null; rejection: {created_at: string; reason_code: string | null} | null };
/** Read redacted success events, rather than inferring success from last_used_at. */
export async function getShortcutDeliveryStatus(id: string): Promise<ShortcutDeliveryStatus | null> {
  const r = await bearerGet(`/api/mobile/shortcuts/status?device_id=${encodeURIComponent(id)}`);
  if (r.kind !== "response" || r.status !== 200 || !r.body || typeof r.body !== "object") return null;
  const b = r.body as Record<string, unknown>;
  const date = (v: unknown) => typeof v === "string" && Number.isFinite(Date.parse(v)) ? v : null;
  // A code or an offer left out on purpose is not a problem to report.
  const rejected = b.rejection && typeof b.rejection === "object" ? b.rejection as Record<string, unknown> : null;
  return {testAt:date(b.testAt),captureAt:date(b.captureAt),rejection:rejected && rejected.reason_code !== "NOT_A_TRANSACTION" && date(rejected.created_at) ? {created_at:date(rejected.created_at)!,reason_code:typeof rejected.reason_code === "string" ? rejected.reason_code : null} : null};
}
