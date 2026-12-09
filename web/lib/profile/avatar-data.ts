import "server-only";

import { cache } from "react";
import { supabaseSession } from "../supabase-session-server";
import { AVATAR_BUCKET, type Avatar, DEFAULT_AVATAR, parseAvatar } from "./avatar";

export type MyAvatar = {
  userId: string;
  email: string;
  /** What initials are made from. */
  name: string;
  avatar: Avatar;
  /** A one-hour link to the person's own photo; never another person's. */
  photoUrl: string | null;
};

/**
 * The signed-in person's avatar, for the header and Settings. Own photo only,
 * read under their own session (the bucket's policy is owner-only). Null when
 * signed out or when anything fails: the caller then shows the plain icon.
 */
export const getMyAvatar = cache(async (): Promise<MyAvatar | null> => {
  try {
    const supabase = await supabaseSession();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return null;
    const { data } = await supabase
      .from("profiles")
      .select("first_name, last_name, display_name, profile_avatar")
      .eq("id", user.id)
      .maybeSingle();
    if (!data) return null;
    const avatar = parseAvatar(data.profile_avatar, user.id);
    let photoUrl: string | null = null;
    if (avatar.kind === "photo" && avatar.path) {
      const signed = await supabase.storage.from(AVATAR_BUCKET)
        .createSignedUrl(avatar.path, 3600);
      photoUrl = signed.data?.signedUrl ?? null;
    }
    const name = data.display_name ||
      [data.first_name, data.last_name].filter(Boolean).join(" ") ||
      user.email || "";
    return { userId: user.id, email: user.email ?? "", name, avatar: avatar ?? DEFAULT_AVATAR, photoUrl };
  } catch {
    return null;
  }
});
