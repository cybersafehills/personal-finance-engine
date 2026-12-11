"use server";
import { requireSession } from "../../../../lib/console/access";
import { back } from "../../../../lib/console/flash";
const BASE = "/overview/growth";
export async function draftPresentation(form: FormData) {
  const session = await requireSession();
  const { error } = await session.supabase.rpc("console_create_growth_flow", { p_order: form.get("order") === "goals_first" ? ["goals","challenges","habits","providers"] : ["challenges","goals","habits","providers"], p_name: String(form.get("name") ?? "").slice(0,80), p_percent: Number(form.get("percent")) });
  back(BASE, error ? "err" : "ok", error ? "Draft could not be saved. Check your role and values." : "Draft saved. A different authorized administrator must approve activation.");
}
export async function setPresentation(form: FormData) {
  const session = await requireSession();
  const id = String(form.get("id")); const status = String(form.get("status"));
  if (!/^[0-9a-f-]{36}$/i.test(id) || !["active","stopped"].includes(status)) back(BASE,"err","Invalid presentation.");
  const { error } = await session.supabase.rpc("console_set_growth_presentation", { p_id:id,p_status:status });
  back(BASE,error ? "err" : "ok",error ? "Change refused. Activation requires a different authorized administrator." : "Presentation status updated.");
}
