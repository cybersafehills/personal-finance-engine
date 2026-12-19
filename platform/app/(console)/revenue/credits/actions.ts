"use server";

import { requireSession } from "../../../../lib/console/access";
import { friendlyError } from "../../../../lib/console/errors";
import { back } from "../../../../lib/console/flash";
import { REWARD_LABEL, SERVICE_LABEL, UUID, readAdjustment, wholeNumber } from "../../../../lib/console/credits";

const PATH = "/revenue/credits";
const str = (f: FormData, k: string, max = 600) => String(f.get(k) ?? "").slice(0, max);
type Session = Awaited<ReturnType<typeof requireSession>>;

/** A refusal by the database is recorded in the audit trail, as the other console actions do. */
async function call(session: Session, fn: string, args: Record<string, unknown>): Promise<string | null> {
  const { error } = await session.supabase.rpc(fn, args);
  if (!error) return null;
  if (error.code === "42501" && !error.message.includes("mfa_required")) {
    await session.supabase.rpc("console_record_audit", { p_action: "permission.denied", p_target_type: "rpc", p_target_id: fn, p_outcome: "denied" })
      .then(() => undefined, () => undefined);
  }
  return friendlyError(error.message);
}

export async function saveService(form: FormData) {
  const session = await requireSession();
  const service = str(form, "service", 40);
  if (!SERVICE_LABEL[service]) back(PATH, "err", "Unknown service.");
  const cost = wholeNumber(str(form, "cost", 10), 1, 100000);
  if (!cost.ok) back(PATH, "err", "Enter a whole number of credits from 1 to 100,000, or leave it blank.");
  const enabled = form.get("enabled") === "on";
  const err = await call(session, "console_credit_service_save", { p_service: service, p_cost: cost.value, p_enabled: enabled });
  if (err) back(PATH, "err", err);
  back(PATH, "ok", `${SERVICE_LABEL[service]} saved. ${enabled ? "Customers are charged at this price once credits are on." : "It is not offered."}`);
}

export async function saveReward(form: FormData) {
  const session = await requireSession();
  const event = str(form, "event", 40);
  if (!REWARD_LABEL[event]) back(PATH, "err", "Unknown reward.");
  const credits = wholeNumber(str(form, "credits", 10), 1, 100000);
  const days = wholeNumber(str(form, "days", 10), 1, 3650);
  if (!credits.ok || !days.ok) back(PATH, "err", "Use whole numbers: credits 1 to 100,000 and expiry 1 to 3,650 days, or leave blank.");
  const enabled = form.get("enabled") === "on";
  const err = await call(session, "console_credit_reward_save", { p_event: event, p_credits: credits.value, p_expires_days: days.value, p_enabled: enabled });
  if (err) back(PATH, "err", err);
  back(PATH, "ok", `Reward saved. ${enabled ? "It is given from now on, while credits are on." : "It is switched off."}`);
}

export async function adjustCredits(form: FormData) {
  const session = await requireSession();
  const parsed = readAdjustment({ user: str(form, "user", 36), amount: str(form, "amount", 10), reason: str(form, "reason"), expires: str(form, "expires", 10), key: str(form, "key", 100) });
  const target = UUID.test(str(form, "user", 36)) ? `${PATH}?user=${str(form, "user", 36)}` : PATH;
  if (!parsed.ok) back(target, "err", parsed.error);
  const a = parsed.value;
  const err = await call(session, "console_credit_adjust", { p_user: a.user, p_amount: a.amount, p_reason: a.reason, p_expires_at: a.expiresAt, p_request_key: a.requestKey });
  if (err) back(target, "err", err);
  back(target, "ok", a.amount > 0 ? `${a.amount} credits added.` : `${-a.amount} credits taken away.`);
}

export async function awardFeedback(form: FormData) {
  const session = await requireSession();
  const user = str(form, "user", 36), reference = str(form, "reference", 80).trim();
  const target = UUID.test(user) ? `${PATH}?user=${user}` : PATH;
  if (!UUID.test(user)) back(target, "err", "Enter the customer's full user ID.");
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{2,79}$/.test(reference)) back(target, "err", "Name the feedback with 3 to 80 letters, numbers, dots or dashes.");
  const { data, error } = await session.supabase.rpc("console_credit_feedback_award", { p_user: user, p_reference: reference });
  if (error) back(target, "err", friendlyError(error.message));
  const status = (data as { status?: string } | null)?.status;
  if (status === "already") back(target, "err", "This person already has credits for that feedback reference.");
  if (status !== "granted") back(target, "err", "Nothing was given: credits or the feedback reward are off.");
  back(target, "ok", "Feedback reward given.");
}

export async function reverseCharge(form: FormData) {
  const session = await requireSession();
  const reservation = str(form, "reservation", 36), user = str(form, "user", 36), reason = str(form, "reason").trim();
  const target = UUID.test(user) ? `${PATH}?user=${user}` : PATH;
  if (!UUID.test(reservation)) back(target, "err", "Unknown charge.");
  if (reason.length < 10) back(target, "err", "Give a reason of 10 to 500 characters.");
  const err = await call(session, "console_credit_reverse", { p_reservation: reservation, p_reason: reason });
  if (err) back(target, "err", err);
  back(target, "ok", "Refunded. The credits and any allowance use are back with the customer.");
}
