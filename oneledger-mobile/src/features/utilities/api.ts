import { supabase } from "@/api/supabase";
import { activeWorkspace } from "@/features/pay/payment-accounts";

import { UTILITY_SERVICES, UTILITY_SLOTS, type UtilityCode, type UtilitySlot } from "../../../../web/shared/utility-services";
import { toSavedId, type SavedId, type SavedIdRow, type UtilityState } from "./model";

// Saved utility IDs are the Space's saved payees (trusted_recipients), read and
// written under its row policies like the others. A meter is saved by the same
// function as before (save_meter), so one saved earlier is here and is never
// stored twice.

const ID_COLUMNS = "id, display_name, kind, account_reference, bill_service, bill_provider, usual_amount, is_default";

const one = <T,>(v: T | T[] | null | undefined): T | undefined => (Array.isArray(v) ? v[0] : (v ?? undefined));

/** Every published code that pays a utility. Read live each time: a code can change. Throws when it can't be checked. */
export async function loadUtilityCodes(): Promise<UtilityCode[]> {
  if (!supabase) throw new Error("not connected");
  const { data, error } = await supabase
    .from("service_codes")
    .select(
      `id, intent, state, effective_from, effective_to, ussd_template, accepts_parameters, supported_networks, caution_text,
       provider:service_providers!inner(slug, display_name),
       parameters:service_code_parameters(key, kind, required, format_regex, min_length, max_length)`,
    )
    .in("intent", [...UTILITY_SERVICES])
    .eq("state", "published");
  if (error) throw new Error("codes unavailable");
  type Row = Omit<UtilityCode, "provider" | "parameters"> & {
    provider: UtilityCode["provider"] | UtilityCode["provider"][] | null;
    parameters: UtilityCode["parameters"] | null;
  };
  return ((data ?? []) as unknown as Row[]).flatMap((row) => {
    const provider = one(row.provider);
    return provider ? [{ ...row, provider, supported_networks: row.supported_networks ?? [], parameters: row.parameters ?? [] }] : [];
  });
}

export async function loadUtilityIds(): Promise<SavedId[]> {
  if (!supabase) throw new Error("not connected");
  const { workspaceId } = await activeWorkspace();
  const { data, error } = await supabase
    .from("trusted_recipients")
    .select(ID_COLUMNS)
    .eq("workspace_id", workspaceId)
    .in("kind", ["meter", "biller"])
    .order("created_at", { ascending: true });
  if (error) throw new Error("saved numbers unavailable");
  return ((data ?? []) as SavedIdRow[]).flatMap((row) => toSavedId(row) ?? []);
}

/** Both together, or it throws: half an answer can't tell "no code" from "not read". */
export async function loadUtilities(): Promise<UtilityState> {
  const [codes, ids] = await Promise.all([loadUtilityCodes(), loadUtilityIds()]);
  const unknown = [...new Set(ids.map((i) => i.provider))].filter((p) => !UTILITY_SLOTS.some((s) => s.provider === p));
  const names: Record<string, string> = {};
  if (supabase && unknown.length > 0) {
    // Only a nicer name: without it the row still shows.
    const { data } = await supabase.from("service_providers").select("slug, display_name").in("slug", unknown);
    for (const row of (data ?? []) as { slug: string; display_name: string }[]) names[row.slug] = row.display_name;
  }
  return { codes, ids, names };
}

export type SaveResult = { ok: true; id: string } | { ok: false; reason: "duplicate" | "failed" };

const failure = (error: { code?: string }): SaveResult => ({ ok: false, reason: error.code === "23505" ? "duplicate" : "failed" });

export async function addUtilityId(slot: Pick<UtilitySlot, "service" | "provider">, number: string, name: string): Promise<SaveResult> {
  if (!supabase) return { ok: false, reason: "failed" };
  try {
    const { workspaceId, userId } = await activeWorkspace();
    if (slot.service === "buy_electricity") {
      const { data, error } = await supabase.rpc("save_meter", { p_workspace: workspaceId, p_meter: number, p_name: name, p_make_default: false });
      return error ? failure(error) : { ok: true, id: data as string };
    }
    const { data, error } = await supabase
      .from("trusted_recipients")
      .insert({
        workspace_id: workspaceId,
        created_by: userId,
        display_name: name,
        kind: "biller",
        account_reference: number,
        bill_service: slot.service,
        bill_provider: slot.provider,
      })
      .select("id")
      .single();
    return error ? failure(error) : { ok: true, id: (data as { id: string }).id };
  } catch {
    return { ok: false, reason: "failed" };
  }
}

/** Asks for the row back: a change the row policies refuse touches nothing and is not an error. */
async function change(id: string, values: Record<string, unknown>): Promise<SaveResult> {
  if (!supabase) return { ok: false, reason: "failed" };
  const { data, error } = await supabase.from("trusted_recipients").update(values).eq("id", id).select("id");
  if (error) return failure(error);
  return data?.length ? { ok: true, id } : { ok: false, reason: "failed" };
}

export const editUtilityId = (id: string, number: string, name: string) => change(id, { account_reference: number, display_name: name });

export const setUsualAmount = (id: string, amount: number | null) => change(id, { usual_amount: amount });

export async function removeUtilityId(id: string): Promise<boolean> {
  if (!supabase) return false;
  const { data, error } = await supabase.from("trusted_recipients").delete().eq("id", id).select("id");
  return !error && !!data?.length;
}

export async function makeMainMeter(number: string): Promise<boolean> {
  if (!supabase) return false;
  const { workspaceId } = await activeWorkspace();
  const { error } = await supabase.rpc("save_meter", { p_workspace: workspaceId, p_meter: number, p_name: null, p_make_default: true });
  return !error;
}
