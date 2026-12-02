import { fetchMoreFlags } from "@/api/mobile-api";
import { supabase } from "@/api/supabase";

// "Account sharing": what each household can see of the accounts you own.
// The database functions enforce ownership and membership. Anything that lets
// a household see MORE (share, resume) first asks the server whether sharing is
// switched on. Anything that lets them see LESS (pause, stop, make private) is
// never held back by that switch or by a failed lookup.

export type ShareMode = "share_transactions" | "share_account";

export type ShareLink = {
  workspaceId: string;
  workspaceName: string | null;
  mode: ShareMode;
  paused: boolean;
  isDefault: boolean;
};

export type SharedSource = {
  id: string;
  name: string;
  provider: string;
  currency: string;
  maskedIdentifier: string | null;
  /** The most any household may see. */
  ceiling: "personal_only" | ShareMode;
  links: ShareLink[];
};

export type Result = { ok: true } | { ok: false; message: string };

export const MODE_LABELS: Record<ShareMode, string> = {
  share_transactions: "Transactions only",
  share_account: "Balance & transactions",
};

type Row = {
  id: string;
  display_name: string;
  provider: string;
  currency: string;
  masked_identifier: string | null;
  visibility_mode: SharedSource["ceiling"];
  source_space_links: { workspace_id: string; visibility_mode: ShareMode; status: string; is_default_target: boolean; workspaces: { name: string } | null }[] | null;
};

/** Throws on any failure: a failed read must never make an account look private. */
export async function loadSharedSources(): Promise<SharedSource[]> {
  if (!supabase) throw new Error("not configured");
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) throw new Error("user unavailable");
  const { data, error } = await supabase
    .from("financial_sources")
    .select("id,display_name,provider,currency,masked_identifier,visibility_mode,source_space_links(workspace_id,visibility_mode,status,is_default_target,workspaces(name))")
    .eq("owner_user_id", auth.user.id)
    .order("created_at", { ascending: true });
  if (error || !data) throw new Error("sources unavailable");
  return (data as unknown as Row[]).map((row) => ({
    id: row.id,
    name: row.display_name,
    provider: row.provider,
    currency: row.currency,
    maskedIdentifier: row.masked_identifier,
    ceiling: row.visibility_mode,
    links: (row.source_space_links ?? [])
      .filter((l) => l.status !== "revoked")
      .map((l) => ({ workspaceId: l.workspace_id, workspaceName: l.workspaces?.name ?? null, mode: l.visibility_mode, paused: l.status === "paused", isDefault: l.is_default_target })),
  }));
}

const OFFLINE = "Couldn't reach OneLedger. Check your connection and try again.";
const GENERIC = "Couldn't save that change. Please try again.";
const SWITCHED_OFF = "Sharing isn't available right now, so nothing was changed.";
// The database's own plain sentences; any other database text stays hidden.
const SAFE = /^(Only the owner of a financial source|You must be a member of that Space|Per-source sharing applies|That Space is not active|That source is not shared|Space not found)/;

async function rpc(fn: string, args: Record<string, unknown>): Promise<Result> {
  if (!supabase) return { ok: false, message: "The app isn't connected yet." };
  try {
    const { error } = await supabase.rpc(fn, args);
    if (!error) return { ok: true };
    return { ok: false, message: SAFE.test(error.message) ? error.message : GENERIC };
  } catch {
    return { ok: false, message: OFFLINE };
  }
}

async function sharingIsOn(): Promise<Result> {
  try {
    const flags = await fetchMoreFlags();
    if (!flags) return { ok: false, message: OFFLINE };
    return flags.spaces === true ? { ok: true } : { ok: false, message: SWITCHED_OFF };
  } catch {
    return { ok: false, message: OFFLINE };
  }
}

const setStatus = (sourceId: string, workspaceId: string, status: "active" | "paused" | "revoked") =>
  rpc("set_source_space_link_status", { p_source_id: sourceId, p_workspace_id: workspaceId, p_status: status });

export async function shareSource(sourceId: string, workspaceId: string, mode: ShareMode, isDefault: boolean): Promise<Result> {
  const on = await sharingIsOn();
  if (!on.ok) return on;
  return rpc("allocate_source_to_space", { p_source_id: sourceId, p_workspace_id: workspaceId, p_visibility_mode: mode, p_is_default: isDefault });
}

export async function resumeSharing(sourceId: string, workspaceId: string): Promise<Result> {
  const on = await sharingIsOn();
  if (!on.ok) return on;
  return setStatus(sourceId, workspaceId, "active");
}

export const pauseSharing = (sourceId: string, workspaceId: string) => setStatus(sourceId, workspaceId, "paused");
export const stopSharing = (sourceId: string, workspaceId: string) => setStatus(sourceId, workspaceId, "revoked");

/**
 * Hides the account from every household. The database function ends only the
 * active shares, so paused ones are ended here too: otherwise "Resume" would
 * bring one back after the account was made private.
 */
export async function makePrivate(source: SharedSource): Promise<Result> {
  const hidden = await rpc("set_source_visibility", { p_source_id: source.id, p_visibility_mode: "personal_only" });
  if (!hidden.ok) return hidden;
  for (const link of source.links.filter((l) => l.paused)) {
    const ended = await stopSharing(source.id, link.workspaceId);
    if (!ended.ok) return { ok: false, message: "The account is private now, but a paused share couldn't be ended. Choose Stop sharing on it." };
  }
  return { ok: true };
}
