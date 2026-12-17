"use client";

import { useState } from "react";
import {
  AVATAR_COLORS,
  type Avatar as AvatarValue,
  DEFAULT_AVATAR,
  initials,
  STICKERS,
} from "../../lib/profile/avatar";

/**
 * Initials, a sticker or a photo on the person's chosen colour, as on the
 * phone. Decorative: the name beside it identifies the person, so screen
 * readers skip it. A photo that fails to load falls back to initials.
 */
export function Avatar({
  name,
  size = 44,
  avatar = DEFAULT_AVATAR,
  photoUrl,
}: {
  name: string;
  size?: number;
  avatar?: AvatarValue;
  photoUrl?: string | null;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const c = AVATAR_COLORS[avatar.color] ?? AVATAR_COLORS.indigo;
  const sticker = STICKERS.find((s) => s.id === avatar.sticker);
  const showPhoto = avatar.kind === "photo" && photoUrl && failed !== photoUrl;
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full"
      style={{ width: size, height: size, backgroundColor: c.bg, color: c.ink }}
    >
      {showPhoto
        ? (
          // eslint-disable-next-line @next/next/no-img-element -- a signed or inline photo, never optimised
          <img
            src={photoUrl}
            alt=""
            width={size}
            height={size}
            onError={() => setFailed(photoUrl)}
            className="h-full w-full object-cover"
          />
        )
        : avatar.kind === "sticker" && sticker
        ? <span style={{ fontSize: size * 0.49, lineHeight: 1 }}>{sticker.glyph}</span>
        : <span className="font-semibold" style={{ fontSize: size * 0.36, lineHeight: 1 }}>{initials(name)}</span>}
    </span>
  );
}
