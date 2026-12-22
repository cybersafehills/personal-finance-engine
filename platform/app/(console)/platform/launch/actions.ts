"use server";

import { requireSession, type Session } from "../../../../lib/console/access";
import { friendlyError } from "../../../../lib/console/errors";
import { back } from "../../../../lib/console/flash";
import { batchSize, confirmWord, confirmed, openingBatch } from "../../../../lib/console/launch";

const PATH = "/platform/launch";
const str = (f: FormData, k: string, max = 20) => String(f.get(k) ?? "").slice(0, max);

/** A refusal by the database is recorded in the audit trail, as the other console actions do. */
async function setLaunched(session: Session, launched: boolean, word: string): Promise<string | null> {
  const { error } = await session.supabase.rpc("console_launch_set", { p_launched: launched, p_confirm: word });
  if (!error) return null;
  if (error.code === "42501" && !error.message.includes("mfa_required")) {
    await session.supabase.rpc("console_record_audit", { p_action: "permission.denied", p_target_type: "rpc", p_target_id: "console_launch_set", p_outcome: "denied" })
      .then(() => undefined, () => undefined);
  }
  return friendlyError(error.message);
}

export async function launch(form: FormData) {
  const session = await requireSession();
  const typed = str(form, "confirm");
  if (!confirmed(true, typed)) back(PATH, "err", `Type ${confirmWord(true)} to launch.`);
  const err = await setLaunched(session, true, confirmWord(true));
  if (err) back(PATH, "err", err);
  back(PATH, "ok", "OneLedger is launched. Sign-up is open. Now email the people who signed up early.");
}

export async function hold(form: FormData) {
  const session = await requireSession();
  if (!confirmed(false, str(form, "confirm"))) back(PATH, "err", `Type ${confirmWord(false)} to go back on hold.`);
  const err = await setLaunched(session, false, confirmWord(false));
  if (err) back(PATH, "err", err);
  back(PATH, "ok", "Back on hold. New sign-ups are held and the websites say Launching soon again.");
}

export async function sendBatch(form: FormData) {
  const session = await requireSession();
  const { data } = await session.supabase.auth.getSession();
  const r = await openingBatch(data.session?.access_token, { dryRun: false, batch: batchSize(str(form, "batch", 4)) });
  if (!r.ok) back(PATH, "err", r.error);
  const { sent, failed, remaining } = r.counts;
  const msg = `${sent} sent${failed ? `, ${failed} failed (they are tried again next time)` : ""}. ${remaining} still to send.`;
  back(PATH, failed ? "err" : "ok", msg);
}
