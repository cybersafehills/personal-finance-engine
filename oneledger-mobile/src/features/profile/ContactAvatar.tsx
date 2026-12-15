import Feather from "@expo/vector-icons/Feather";
import { View } from "react-native";

import { AVATAR_COLORS } from "@/theme/tokens";

import { Avatar } from "./Avatar";
import { hashKey, stickerForKey } from "./stickers";

const COLOR_KEYS = Object.keys(AVATAR_COLORS) as (keyof typeof AVATAR_COLORS)[];

/** The avatar value a contact gets: the same key always gives the same sticker and colour. */
export function contactAvatarFor(key: string) {
  const normalized = key.trim().toLowerCase();
  return { kind: "sticker" as const, color: COLOR_KEYS[hashKey(`color:${normalized}`) % COLOR_KEYS.length], sticker: stickerForKey(normalized).id, path: null };
}

/**
 * A person or merchant in a list: an assigned people sticker (stable from the
 * counterparty id, phone number or name), or a shop icon for merchants. It
 * never shows a photo: a real photo only ever comes from SenderAvatar, when the
 * sender chose to share it on that payment. Hidden from screen readers; the
 * name beside it identifies the contact.
 */
export function ContactAvatar({ name, id, kind = "person", size = 44 }: { name: string; id?: string | null; kind?: "person" | "merchant"; size?: number }) {
  const key = (id && id.trim()) || name;
  if (kind === "merchant") {
    const c = AVATAR_COLORS[COLOR_KEYS[hashKey(`color:${key.trim().toLowerCase()}`) % COLOR_KEYS.length]];
    return (
      <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.bg, alignItems: "center", justifyContent: "center" }}>
        <Feather name="shopping-bag" size={size * 0.42} color={c.ink} />
      </View>
    );
  }
  return (
    <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Avatar name={name} size={size} avatar={contactAvatarFor(key)} />
    </View>
  );
}
