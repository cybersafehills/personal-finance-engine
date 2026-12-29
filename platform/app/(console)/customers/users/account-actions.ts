"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSession } from "../../../../lib/console/access";
import { readActionForm, summarise, type ActionResult, type Outcome } from "../../../../lib/console/customer-accounts";
import { friendlyError } from "../../../../lib/console/errors";
import { back } from "../../../../lib/console/flash";

/** Runs one action on each selected customer. A refusal for one does not stop the others. */
export async function runCustomerAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const session = await requireSession();
  const request = readActionForm(form, new Date());
  if ("problem" in request) return request;

  const single = form.get("from") === "customer";
  const page = single ? `/customers/users/${request.ids[0]}` : "/customers/users";
  const outcomes: Outcome[] = [];
  for (const id of request.ids) {
    const { error } = await session.supabase.rpc("console_customer_action", {
      p_id: id, p_action: request.action, p_reason: request.reason, p_until: request.until,
    });
    if (error?.message.includes("mfa_stale")) {
      // The code can only go stale part-way, so never hide what was already done.
      if (outcomes.length === 0) redirect(`/mfa?reverify=1&next=${encodeURIComponent(page)}`);
      outcomes.push({ id, name: name(form, id), error: "Your two-step code is too old. Try again to enter a new one." });
      continue;
    }
    if (error) console.error("console_customer_action failed:", error.code);
    outcomes.push({ id, name: name(form, id), error: error ? friendlyError(error.message) : null });
  }
  // An erased customer has no page to go back to.
  if (single && request.action === "delete_now" && !outcomes[0].error) back("/customers/users", "ok", summarise(request.action, outcomes));
  revalidatePath("/customers/users", "layout");
  return { action: request.action, outcomes };
}

const name = (form: FormData, id: string) => String(form.get(`name:${id}`) ?? "").slice(0, 80) || id.slice(0, 8);
