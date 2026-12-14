"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  failureForCode,
  isUuid,
  parseNewRequest,
  parseReply,
  supportEnabled,
} from "../../../lib/support/model";
import {
  SupportError,
  createSupportRequest,
  replySupportRequest,
  reopenSupportRequest,
} from "../../../lib/support/server";

export type SupportFormState = { error: string | null };

function enabled() {
  return supportEnabled(process.env.SUPPORT_ENABLED);
}

function messageFor(e: unknown): string {
  if (e instanceof SupportError) return e.failure.message;
  return "Support is unavailable right now. Please try again shortly.";
}

// Opens a request. The hidden clientToken is minted when the form is rendered, so
// a double click, a back-and-resubmit or a retry opens ONE request.
export async function createRequestAction(_prev: SupportFormState, form: FormData): Promise<SupportFormState> {
  if (!enabled()) return { error: "Support is not available yet." };
  const input = parseNewRequest({
    clientToken: form.get("clientToken"),
    category: form.get("category"),
    subject: form.get("subject"),
    body: form.get("body"),
    context: form.get("includePlatform") === "on" ? { platform: "web" } : null,
  });
  if ("error" in input) return { error: failureForCode(input.error).message };
  let id: string;
  try {
    const created = await createSupportRequest(input);
    id = String(created.id);
  } catch (e) {
    return { error: messageFor(e) };
  }
  revalidatePath("/settings/support");
  redirect(`/settings/support/${id}`);
}

async function threadAction(
  kind: "reply" | "reopen",
  _prev: SupportFormState,
  form: FormData,
): Promise<SupportFormState> {
  if (!enabled()) return { error: "Support is not available yet." };
  const id = String(form.get("id") ?? "");
  if (!isUuid(id)) return { error: failureForCode("not_found").message };
  const input = parseReply({ clientToken: form.get("clientToken"), body: form.get("body") });
  if ("error" in input) return { error: failureForCode(input.error).message };
  try {
    if (kind === "reply") await replySupportRequest(id, input);
    else await reopenSupportRequest(id, input);
  } catch (e) {
    return { error: messageFor(e) };
  }
  revalidatePath(`/settings/support/${id}`);
  revalidatePath("/settings/support");
  redirect(`/settings/support/${id}`);
}

export async function replyAction(prev: SupportFormState, form: FormData) {
  return threadAction("reply", prev, form);
}

export async function reopenAction(prev: SupportFormState, form: FormData) {
  return threadAction("reopen", prev, form);
}
