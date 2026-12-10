"use server";
import { revalidatePath } from "next/cache";
import { consoleRpc, requireSession } from "../../../../lib/console/access";
import { back } from "../../../../lib/console/flash";
const PATH = "/platform/referrals";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function saveCampaign(form: FormData) {
  const session = await requireSession();
  const id = String(form.get("id") ?? "");
  const name = String(form.get("name") ?? "").trim();
  const max = Number(form.get("max_referrals"));
  if ((id && !UUID.test(id)) || !name || name.length > 80 || !Number.isInteger(max) || max < 1 || max > 1000000) back(PATH, "err", "Check the campaign name and limit.");
  const result = await consoleRpc(session, "console_set_referral_campaign", { p_id: id || null, p_name: name, p_enabled: form.get("enabled") === "on", p_max_referrals: max });
  if (!result.ok) back(PATH, "err", "This campaign could not be saved. Check your access and try again.");
  revalidatePath(PATH);
  back(PATH, "ok", id ? "Campaign updated. Rewards remain disabled." : "Paused campaign created.");
}
export async function reviewReferral(form: FormData) {
  const session = await requireSession();
  const id = String(form.get("id") ?? "");
  const status = String(form.get("status") ?? "");
  if (!UUID.test(id) || !["qualified", "rejected", "revoked"].includes(status)) back(PATH, "err", "Invalid review.");
  const result = await consoleRpc(session, "console_review_referral", { p_id: id, p_status: status });
  if (!result.ok) back(PATH, "err", "This review could not be saved. Refresh and try again.");
  revalidatePath(PATH);
  back(PATH, "ok", "Review recorded. No reward was issued.");
}
