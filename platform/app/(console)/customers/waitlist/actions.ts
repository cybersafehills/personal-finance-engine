"use server";
import { revalidatePath } from "next/cache";
import { consoleRpc, requireSession } from "../../../../lib/console/access";
import { back } from "../../../../lib/console/flash";

const PATH = "/customers/waitlist";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function removeSignup(form: FormData) {
  const session = await requireSession();
  const id = String(form.get("id") ?? "");
  if (!UUID.test(id)) back(PATH, "err", "Invalid sign-up.");
  const result = await consoleRpc(session, "console_waitlist_remove", { p_id: id });
  if (!result.ok) back(PATH, "err", "This sign-up could not be removed. Check your access and try again.");
  revalidatePath(PATH);
  back(PATH, "ok", "Removed from the waitlist.");
}
