"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { supabaseSession } from "../../../lib/supabase-session-server";
import { headers } from "next/headers";
import { changePhoneNumber, confirmVerification, startVerification } from "../../../lib/phone-numbers/service";
import { phoneActor } from "../../../lib/phone-numbers/security";
import { smsLocale } from "../../../lib/phone-numbers/words";

const signedOut = (locale?: string) => ({ ok: false as const, status: "unauthorized", error: smsLocale(locale) === "fr" ? "Connectez-vous d’abord." : "Sign in first." });

function refresh() {
  revalidatePath("/settings/phone-numbers");
  revalidatePath("/onboarding/phone");
  revalidatePath("/pay", "layout");
}

export async function requestPhoneCode(phone: string, operation?: string, language?: string, resend = false) {
  const actor = await phoneActor(await headers());
  return actor ? startVerification(actor, phone, smsLocale(language), operation, resend) : signedOut(language);
}

export async function confirmPhoneCode(challengeId: string, code: string, language?: string) {
  const actor = await phoneActor(await headers());
  if (!actor) return signedOut(language);
  const result = await confirmVerification(actor, challengeId, code, smsLocale(language));
  if (result.ok) refresh();
  return result;
}

export async function updatePhoneNumber(action: "primary" | "remove", id: string, language?: string) {
  const actor = await phoneActor(await headers());
  if (!actor) return signedOut(language);
  const result = await changePhoneNumber(actor, action, id, smsLocale(language));
  if (result.ok) refresh();
  return result;
}

export async function signOutForPhone() {
  await (await supabaseSession()).auth.signOut();
  redirect("/login?next=%2Fsettings%2Fphone-numbers");
}
