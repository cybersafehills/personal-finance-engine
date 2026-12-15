// A person's profile avatar: initials, a curated sticker, or their own photo.
// A port of the phone app's features/profile/model.ts. The database check
// constraint on profiles.profile_avatar (5 colours, a sticker slug, the photo path
// pattern) is the source of truth; this only decides what the UI may show and
// send. Account appearance only - never used for authorization.

export const AVATAR_COLORS = {
  indigo: { bg: "#E9EEFF", ink: "#334D9F" },
  mint: { bg: "#DFF5EC", ink: "#176952" },
  peach: { bg: "#FFF0DE", ink: "#9B520B" },
  rose: { bg: "#FCE7EF", ink: "#993658" },
  lilac: { bg: "#EFE7FF", ink: "#6540A3" },
} as const;
export type AvatarColor = keyof typeof AVATAR_COLORS;
export const AVATAR_COLOR_KEYS = Object.keys(AVATAR_COLORS) as AvatarColor[];

import { isStickerId, LEGACY_STICKERS, PEOPLE_STICKERS } from "./stickers.ts";
export {
  SKIN_TONES,
  STICKER_CATEGORIES,
  stickerById,
  stickerForKey,
  stickersFor,
} from "./stickers.ts";

/** Every valid sticker: the original eight plus the people catalogue (same ids as the phone). */
export const STICKERS: readonly { id: string; glyph: string; label: string }[] = [
  ...LEGACY_STICKERS,
  ...PEOPLE_STICKERS,
];

export type AvatarColor = keyof typeof AVATAR_COLORS;
export const AVATAR_COLOR_KEYS = Object.keys(AVATAR_COLORS) as AvatarColor[];

export const STICKERS = [
  { id: "sparkles", glyph: "✨", label: "Sparkles" },
  { id: "sun", glyph: "☀️", label: "Sun" },
  { id: "leaf", glyph: "🌿", label: "Leaf" },
  { id: "mountain", glyph: "🏔️", label: "Mountain" },
  { id: "rocket", glyph: "🚀", label: "Rocket" },
  { id: "coffee", glyph: "☕", label: "Coffee" },
  { id: "cat", glyph: "🐱", label: "Cat" },
  { id: "wave", glyph: "🌊", label: "Wave" },
] as const;

export type Avatar = {
  kind: "initials" | "sticker" | "photo";
  color: AvatarColor;
  sticker: string | null;
  path: string | null;
  /** Set when the person picked initials themselves, so the phone does not assign a sticker. */
  chosen?: true;
};

export const DEFAULT_AVATAR: Avatar = {
  kind: "initials",
  color: "indigo",
  sticker: null,
  path: null,
};

/** The bucket's own limit is 2 MB, but a bigger photo shows recipients initials. */
export const MAX_AVATAR_BYTES = 524_288;
/** What the browser re-encodes to: the phone app uses the same size. */
export const AVATAR_PIXELS = 512;
export const AVATAR_BUCKET = "profile-avatars";

export function initials(name: string): string {
  const cleaned = name.includes("@")
    ? name.split("@")[0].replace(/[._-]+/g, " ")
    : name;
  return cleaned.trim().split(/\s+/).filter(Boolean).slice(0, 2)
    .map((s) => Array.from(s)[0]).join("").toLocaleUpperCase() || "U";
}

const PHOTO_PATH = /^[\da-f-]{36}\/[-\da-f]{36}\.jpg$/;

/** Anything unexpected becomes the default; a photo path must sit in the user's own folder. */
export function parseAvatar(raw: unknown, userId: string): Avatar {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_AVATAR };
  const r = raw as Record<string, unknown>;
  const color: AvatarColor =
    typeof r.color === "string" && Object.hasOwn(AVATAR_COLORS, r.color)
      ? (r.color as AvatarColor)
      : "indigo";
  if (r.kind === "sticker" && isStickerId(r.sticker)) {
    return { kind: "sticker", color, sticker: r.sticker as string, path: null };
  }
  if (
    r.kind === "photo" && typeof r.path === "string" &&
    r.path.startsWith(`${userId}/`) && PHOTO_PATH.test(r.path)
  ) {
    return { kind: "photo", color, sticker: null, path: r.path };
  }
  if (r.kind === "initials" && r.chosen === true) return { ...DEFAULT_AVATAR, color, chosen: true };
  return { ...DEFAULT_AVATAR, color };
}

/** True for the avatar nobody has customised: the header keeps its plain icon then. */
export function isDefaultAvatar(a: Avatar): boolean {
  return a.kind === "initials" && a.color === DEFAULT_AVATAR.color;
}

/** A JPEG: the two start-of-image bytes, and not larger than recipients will show. */
export function checkPhotoBytes(
  bytes: Uint8Array,
): "ok" | "empty" | "too_large" | "not_jpeg" {
  if (bytes.length === 0) return "empty";
  if (bytes.length > MAX_AVATAR_BYTES) return "too_large";
  return bytes[0] === 0xff && bytes[1] === 0xd8 ? "ok" : "not_jpeg";
}

/** The new object name: always a fresh one, so a replaced photo shows as a new version. */
export function newPhotoPath(userId: string, id: string): string {
  return `${userId}/${id}.jpg`;
}
