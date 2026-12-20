"use server";

import { revalidatePath } from "next/cache";
import { supabaseSession } from "../../../lib/supabase-session-server";
import { isPhoneVerificationEnabled } from "../../../lib/phone-numbers/gate";
import {
  changePhoneNumber,
  confirmVerification,
  startVerification,
} from "../../../lib/phone-numbers/service";

const OFF = { ok: false as const, error: "Phone verification isn't available yet." };
const SIGNED_OUT = { ok: false as const, error: "Sign in first." };

async function userId(): Promise<string | null> {
  const { data: { user } } = await (await supabaseSession()).auth.getUser();
  return user?.id ?? null;
}

function refresh() {
  revalidatePath("/settings/phone-numbers");
  revalidatePath("/onboarding/phone");
  revalidatePath("/pay", "layout");
}

export async function requestPhoneCode(phone: string) {
  if (!isPhoneVerificationEnabled()) return OFF;
  const id = await userId();
  return id ? startVerification(id, phone) : SIGNED_OUT;
}

export async function confirmPhoneCode(challengeId: string, code: string) {
  if (!isPhoneVerificationEnabled()) return OFF;
  const id = await userId();
  if (!id) return SIGNED_OUT;
  const result = await confirmVerification(id, challengeId, code);
  if (result.ok) refresh();
  return result;
}

export async function updatePhoneNumber(action: "primary" | "remove", id: string) {
  if (!(await userId())) return SIGNED_OUT;
  const result = await changePhoneNumber(action, id);
  if (result.ok) refresh();
  return result;
}
