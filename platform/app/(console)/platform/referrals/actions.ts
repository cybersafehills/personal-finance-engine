"use server";

import { redirect } from "next/navigation";
import { requireSession } from "../../../../lib/console/access";
import { friendlyError } from "../../../../lib/console/errors";
import { back } from "../../../../lib/console/flash";
import { isStatus, readValues, toTerms } from "../../../../lib/console/referrals";

const PATH = "/platform/referrals";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const str = (f: FormData, k: string, max = 500) => String(f.get(k) ?? "").slice(0, max);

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

/** Returns what to fix, so nothing typed is lost; moves to the campaign once saved. */
export async function saveCampaign(_: { error: string | null }, form: FormData): Promise<{ error: string | null }> {
  const session = await requireSession();
  const id = str(form, "id", 36);
  if (id && !UUID.test(id)) return { error: "Unknown campaign." };
  const parsed = toTerms(readValues(str(form, "values", 8000)), form.get("started") === "yes");
  if (!parsed.ok) return { error: parsed.error };
  const { data, error } = await call<string>(session, "console_referral_campaign_save", { p_id: id || null, p_terms: parsed.terms });
  if (error !== null) return { error };
  redirect(`${PATH}/${data}?ok=${encodeURIComponent(id ? "Campaign saved." : "Draft saved. Nobody sees it until the Platform Owner starts it.")}`);
}

const DONE: Record<string, string> = {
  draft: "Saved.", live: "The campaign is running. People can see it in OneLedger now.", scheduled: "The campaign is set to start on its start date.",
  paused: "Paused. Nobody new can join; friends who already joined still count.", ended: "Ended. Friends who already joined still count, and rewards stay.",
};
export async function campaignAction(form: FormData) {
  const session = await requireSession();
  const id = str(form, "id", 36), action = str(form, "action", 20);
  if (!UUID.test(id) || !["launch", "resume", "pause", "end", "discard"].includes(action)) back(PATH, "err", "Unknown action.");
  const { data, error } = await call<string>(session, "console_referral_campaign_action", { p_id: id, p_action: action });
  if (error !== null) back(`${PATH}/${id}`, "err", error);
  if (data === "discarded") back(PATH, "ok", "Draft discarded.");
  back(`${PATH}/${id}`, "ok", DONE[data] ?? "Done.");
}

export async function reviewReferral(form: FormData) {
  const session = await requireSession();
  const id = str(form, "id", 36), campaign = str(form, "campaign", 36), status = str(form, "status", 20), tab = str(form, "tab", 20);
  if (!UUID.test(id) || !UUID.test(campaign) || !["qualified", "rejected", "revoked"].includes(status)) back(PATH, "err", "Unknown referral.");
  const path = `${PATH}/${campaign}${isStatus(tab) ? `?s=${tab}` : ""}`;
  const { error } = await call<null>(session, "console_review_referral", { p_id: id, p_status: status, p_note: str(form, "note") || null });
  if (error !== null) back(path, "err", error);
  back(path, "ok", status === "qualified" ? "Counted. Any free days have been added for both people." : status === "rejected" ? "Refused. Nothing was given." : "Taken back. Days already used stay used; the rest have stopped.");
}

export async function checkNow(form: FormData) {
  const session = await requireSession();
  const campaign = str(form, "campaign", 36);
  const path = UUID.test(campaign) ? `${PATH}/${campaign}` : PATH;
  const { data, error } = await call<{ checked: number; counted: number; expired: number }>(session, "console_referral_check", {});
  if (error !== null) back(path, "err", error);
  back(path, "ok", `Checked ${data.checked} ${data.checked === 1 ? "friend" : "friends"}: ${data.counted} now count, ${data.expired} ran out of time.`);
}
