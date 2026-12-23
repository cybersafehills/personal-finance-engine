"use server";

import { redirect } from "next/navigation";
import { requireSession } from "../../../../lib/console/access";
import { friendlyError } from "../../../../lib/console/errors";
import { back } from "../../../../lib/console/flash";
import { NETWORKS, PROVIDER_KINDS, planImport, slugify, toPayload, type Directory, type ImportLine } from "../../../../lib/console/ussd";

const PATH = "/platform/ussd";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const str = (f: FormData, k: string, max = 500) => String(f.get(k) ?? "").slice(0, max);
const count = (n: number) => `${n} ${n === 1 ? "code" : "codes"}`;

type Session = Awaited<ReturnType<typeof requireSession>>;
/** A refusal by the database goes in the audit trail, as consoleRpc does. */
async function call<T>(session: Session, fn: string, args: Record<string, unknown> = {}): Promise<{ data: T; error: null } | { data: null; error: string }> {
  const { data, error } = await session.supabase.rpc(fn, args);
  if (!error) return { data: data as T, error: null };
  if (error.code === "42501" && !error.message.includes("mfa_required")) {
    await session.supabase.rpc("console_record_audit", { p_action: "permission.denied", p_target_type: "rpc", p_target_id: fn, p_outcome: "denied" })
      .then(() => undefined, () => undefined);
  }
  // A list of codes stops at the first bad one, so say which it was.
  const row = /^row (\d+):/.exec(error.message)?.[1];
  const slug = /^[a-z_]+: ([a-z0-9-]+)$/.exec(error.message)?.[1];
  return { data: null, error: `${row ? `Row ${Number(row) + 1}: ` : slug ? `${slug}: ` : ""}${friendlyError(error.message)}` };
}

/** Returns what to fix, so nothing typed is lost; moves to the code once saved. */
export async function saveCode(_: { error: string | null }, form: FormData): Promise<{ error: string | null }> {
  const session = await requireSession();
  const id = str(form, "id", 36), publish = form.get("then") === "publish", checked = form.get("checked") === "yes";
  if (id && !UUID.test(id)) return { error: "Unknown code." };
  let values: unknown;
  try { values = JSON.parse(str(form, "values", 60_000)); } catch { return { error: "The form could not be read. Reload the page and try again." }; }
  const parsed = toPayload(values, id || null, Number(str(form, "version", 10)) || null);
  if (!parsed.ok) return { error: parsed.error };
  if (publish && !checked) return { error: "Tick the box to confirm you checked this code before publishing it." };
  const saved = await call<string>(session, "console_ussd_code_save", { p_payload: parsed.payload, p_confirmed: checked });
  if (saved.error !== null) return { error: saved.error };
  if (publish) {
    const done = await call<number>(session, "console_ussd_codes_action", { p_ids: [saved.data], p_action: "publish", p_confirmed: true });
    if (done.error !== null) redirect(`${PATH}/${saved.data}?err=${encodeURIComponent(`Saved, but not live. ${done.error}`)}`);
  }
  redirect(`${PATH}/${saved.data}?ok=${encodeURIComponent(publish ? "Live. Phones get it the next time they sync." : form.get("live") === "yes" ? "Saved. Phones get the change the next time they sync." : "Saved as a draft. Nobody sees it until it is published.")}`);
}

const DONE: Record<string, (n: number) => string> = {
  publish: (n) => `${count(n)} live. Phones get ${n === 1 ? "it" : "them"} the next time they sync.`,
  pause: (n) => `${count(n)} paused. Phones drop ${n === 1 ? "it" : "them"} the next time they sync.`,
  remove: (n) => `${count(n)} removed.`,
};
export async function codesAction(form: FormData) {
  const session = await requireSession();
  const ids = form.getAll("ids").map(String), action = str(form, "action", 20), from = str(form, "from", 300);
  const path = from === PATH || from.startsWith(`${PATH}?`) || from.startsWith(`${PATH}/`) ? from : PATH;
  if (!(action in DONE)) back(path, "err", "Unknown action.");
  if (!ids.length || !ids.every((x) => UUID.test(x))) back(path, "err", "Select at least one code.");
  const { data, error } = await call<number>(session, "console_ussd_codes_action", { p_ids: ids, p_action: action, p_confirmed: form.get("checked") === "yes", p_reason: str(form, "reason", 200) || null });
  if (error !== null) back(path, "err", `Nothing was changed. ${error}`);
  back(path, "ok", DONE[action](data));
}

export type ImportState = { text: string; error: string | null; lines: ImportLine[]; live: number };
/** "check" only reads the rows; "save" reads them again and sends them, all or nothing. */
export async function importCodes(_: ImportState, form: FormData): Promise<ImportState> {
  const session = await requireSession();
  // Browsers send line breaks as CRLF; the form compares this with what is in the box.
  const text = str(form, "text", 1_000_000).replace(/\r\n?/g, "\n"), then = str(form, "then", 10), checked = form.get("checked") === "yes";
  const dir = await call<Directory>(session, "console_ussd_directory");
  if (dir.error !== null) return { text, error: dir.error, lines: [], live: 0 };
  const plan = planImport(text, dir.data);
  const state = { text, error: plan.error, lines: plan.lines, live: plan.live };
  if (plan.error || then === "check") return state;
  if (plan.lines.some((l) => l.status === "error")) return { ...state, error: "Fix the rows marked below first. Nothing was added." };
  if (then === "publish" && !checked) return { ...state, error: "Tick the box to confirm you checked these codes before publishing them." };
  const { data, error } = await call<{ added: number; changed: number }>(session, "console_ussd_import", { p_rows: plan.rows, p_publish: then === "publish", p_confirmed: checked });
  if (error !== null) return { ...state, error: `Nothing was added. ${error}` };
  back(PATH, "ok", `${data.added} added, ${data.changed} changed. ${then === "publish" ? "They are live." : "New ones are drafts until published."}`);
}

export async function saveProvider(form: FormData) {
  const session = await requireSession();
  const id = str(form, "id", 36), name = str(form, "name", 80).trim(), kind = str(form, "kind", 20);
  const path = `${PATH}/providers`;
  if (id && !UUID.test(id)) back(path, "err", "Unknown provider.");
  if (name.length < 2 || !(kind in PROVIDER_KINDS)) back(path, "err", "Enter a name and choose a type.");
  const { error } = await call<string>(session, "console_ussd_provider_save", {
    p_id: id || null, p_slug: slugify(name), p_name: name, p_kind: kind,
    p_networks: form.getAll("networks").map(String).filter((n) => n in NETWORKS), p_active: !id || form.get("active") === "yes",
  });
  if (error !== null) back(path, "err", error);
  back(path, "ok", id ? `${name} saved.` : `${name} added. You can now add its codes.`);
}
