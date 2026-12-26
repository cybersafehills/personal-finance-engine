"use server";

import { redirect } from "next/navigation";
import { requireSession } from "../../../../lib/console/access";
import { friendlyError } from "../../../../lib/console/errors";
import { back } from "../../../../lib/console/flash";
import { toPayload, toSettings } from "../../../../lib/console/app-content";

const PATH = "/platform/app-content";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LIVE = "Live. Phones get it the next time the app is opened.";
const str = (f: FormData, k: string, max = 500) => String(f.get(k) ?? "").slice(0, max);
type FormState = { error: string | null };

type Session = Awaited<ReturnType<typeof requireSession>>;
/** A refusal by the database goes in the audit trail, as consoleRpc does. */
async function call<T>(session: Session, fn: string, args: Record<string, unknown>): Promise<{ data: T; error: null } | { data: null; error: string }> {
  const { data, error } = await session.supabase.rpc(fn, args);
  if (!error) return { data: data as T, error: null };
  if (error.code === "42501" && !error.message.includes("mfa_required")) {
    await session.supabase.rpc("console_record_audit", { p_action: "permission.denied", p_target_type: "rpc", p_target_id: fn, p_outcome: "denied" })
      .then(() => undefined, () => undefined);
  }
  return { data: null, error: friendlyError(error.message) };
}
function values(form: FormData): unknown {
  try { return JSON.parse(str(form, "values", 60_000)); } catch { return null; }
}

/** Returns what to fix, so nothing typed is lost; moves to the service once saved. */
export async function saveService(_: FormState, form: FormData): Promise<FormState> {
  const session = await requireSession();
  const id = str(form, "id", 36), publish = form.get("then") === "publish", checked = form.get("checked") === "yes";
  if (id && !UUID.test(id)) return { error: "Unknown service." };
  const parsed = toPayload(values(form), id || null, Number(str(form, "version", 10)) || null, publish);
  if (!parsed.ok) return { error: parsed.error };
  if (publish && !checked) return { error: "Tick the box to confirm you checked this before publishing it." };
  const saved = await call<string>(session, "console_app_service_save", { p_payload: parsed.payload, p_publish: publish, p_checked: checked });
  if (saved.error !== null) return { error: saved.error };
  redirect(`${PATH}/${saved.data}?ok=${encodeURIComponent(publish ? LIVE : "Saved as a draft. Nobody sees it until it is published.")}`);
}

export async function hideService(form: FormData) {
  const session = await requireSession();
  const id = str(form, "id", 36), action = str(form, "action", 10);
  if (!UUID.test(id) || !["pause", "remove"].includes(action)) back(PATH, "err", "Unknown action.");
  const { error } = await call<null>(session, "console_app_service_hide", { p_id: id, p_action: action });
  if (error !== null) back(`${PATH}/${id}`, "err", `Nothing was changed. ${error}`);
  back(`${PATH}/${id}`, "ok", action === "pause" ? "Paused. Phones hide it the next time the app is opened." : "Removed.");
}

export async function saveSettings(_: FormState, form: FormData): Promise<FormState> {
  const session = await requireSession();
  const parsed = toSettings(values(form));
  if (!parsed.ok) return { error: parsed.error };
  if (form.get("checked") !== "yes") return { error: "Tick the box to confirm you checked these before publishing them." };
  const { error } = await call<number>(session, "console_app_settings_save", { p_content: parsed.payload, p_expected_version: Number(str(form, "version", 10)) || 0, p_checked: true, p_reason: str(form, "reason", 200) || null });
  if (error !== null) return { error };
  redirect(`${PATH}/settings?ok=${encodeURIComponent(LIVE)}`);
}
