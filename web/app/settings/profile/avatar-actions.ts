"use server";

import { revalidatePath } from "next/cache";
import { randomUUID } from "node:crypto";
import {
  AVATAR_BUCKET,
  AVATAR_COLOR_KEYS,
  type Avatar,
  checkPhotoBytes,
  newPhotoPath,
  parseAvatar,
  STICKERS,
} from "../../../lib/profile/avatar";

import { supabaseSession } from "../../../lib/supabase-session-server";

// Saving the avatar: a new object first, then the profile row, then the old
// object, and the new object removed again if the row could not be saved. The
// same order as the phone app. Only profile_avatar is written here - names are
// saved by the profile form. Session client throughout: the bucket policy lets
// a person write only inside their own folder.

export type AvatarResult = { ok: true } | { ok: false; error: string };

export async function saveAvatarAction(formData: FormData): Promise<AvatarResult> {
  const supabase = await supabaseSession();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sign in again to change your avatar." };

  const kind = formData.get("kind");
  const color = formData.get("color");
  const sticker = formData.get("sticker");
  if (
    (kind !== "initials" && kind !== "sticker" && kind !== "photo") ||
    typeof color !== "string" ||
    !(AVATAR_COLOR_KEYS as string[]).includes(color)
  ) {
    return { ok: false, error: "That avatar choice isn't valid." };
  }

  const { data: before } = await supabase.from("profiles")
    .select("profile_avatar").eq("id", user.id).maybeSingle();
  const previous = parseAvatar(before?.profile_avatar, user.id);

  let next: Avatar;
  let uploaded: string | null = null;
  if (kind === "initials") {
    next = { kind, color: color as Avatar["color"], sticker: null, path: null, chosen: true };
  } else if (kind === "sticker") {
    if (typeof sticker !== "string" || !STICKERS.some((s) => s.id === sticker)) {
      return { ok: false, error: "Choose a sticker." };
    }
    next = { kind, color: color as Avatar["color"], sticker, path: null };
  } else {
    const file = formData.get("photo");
    let path = previous.kind === "photo" ? previous.path : null;
    if (file instanceof File && file.size > 0) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const check = checkPhotoBytes(bytes);
      if (check === "too_large") {
        return { ok: false, error: "Choose a smaller photo." };
      }
      if (check !== "ok") return { ok: false, error: "Choose a JPEG photo." };
      uploaded = newPhotoPath(user.id, randomUUID());
      const { error } = await supabase.storage.from(AVATAR_BUCKET).upload(
        uploaded,
        bytes,
        { contentType: "image/jpeg", upsert: false },
      );
      if (error) {
        return { ok: false, error: "Could not upload your photo. Your profile has not changed." };
      }
      path = uploaded;
    }
    if (!path) return { ok: false, error: "Choose a photo first." };
    next = { kind, color: color as Avatar["color"], sticker: null, path };
  }

  const { data, error } = await supabase.from("profiles")
    .update({ profile_avatar: next }).eq("id", user.id).select("id").maybeSingle();
  if (error || !data) {
    if (uploaded) await supabase.storage.from(AVATAR_BUCKET).remove([uploaded]);
    return { ok: false, error: "Could not save your avatar. Please try again." };
  }
  if (previous.path && previous.path !== next.path) {
    await supabase.storage.from(AVATAR_BUCKET).remove([previous.path])
      .catch(() => undefined);
  }
  revalidatePath("/", "layout");
  return { ok: true };
}
