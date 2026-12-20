import Feather from "@expo/vector-icons/Feather";
import { View } from "react-native";

import { ProviderLogo } from "@/components/brand/ProviderLogo";
import { Text } from "@/components/ds/Text";
import { useMinimalMode } from "@/features/app-experience/MinimalTheme";
import { useTheme } from "@/theme/ThemeProvider";
import { AVATAR_COLORS } from "@/theme/tokens";

import { companyLogo } from "../../../../web/shared/institutions";
import { Avatar } from "./Avatar";
import { hashKey, stickerForKey } from "./stickers";

const COLOR_KEYS = Object.keys(AVATAR_COLORS) as (keyof typeof AVATAR_COLORS)[];

/** The avatar value a contact gets: the same key always gives the same sticker and colour. */
export function contactAvatarFor(key: string) {
  const normalized = key.trim().toLowerCase();
  return { kind: "sticker" as const, color: COLOR_KEYS[hashKey(`color:${normalized}`) % COLOR_KEYS.length], sticker: stickerForKey(normalized).id, path: null };
}

// The utilities have no artwork yet, so their kind is shown instead.
function businessIcon(name: string): "zap" | "droplet" | "shopping-bag" {
  if (/\b(eucl|cash ?power|electricity)\b/i.test(name)) return "zap";
  return /\bwasac\b/i.test(name) ? "droplet" : "shopping-bag";
}

/**
 * A person or merchant in a list: an assigned people sticker (stable from the
 * counterparty id, phone number or name). A business shows its logo when it is one
 * we have artwork for, a symbol for electricity and water, or else a shop icon. It
 * never shows a photo: a real photo only ever comes from SenderAvatar, when the
 * sender chose to share it on that payment. Hidden from screen readers; the
 * name beside it identifies the contact.
 */
export function ContactAvatar({ name, id, kind = "person", size = 44 }: { name: string; id?: string | null; kind?: "person" | "merchant"; size?: number }) {
  const key = (id && id.trim()) || name;
  const minimal = useMinimalMode();
  const { colors } = useTheme();
  // Minimal mode is black and white: no tinted circles or stickers, just initials or a
  // shop symbol on a neutral fill. Real provider logos still show, since they identify.
  if (minimal && !(kind === "merchant" && companyLogo(name))) {
    const initials = name.trim().split(/\s+/).filter((w) => /[a-z]/i.test(w)).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
    return (
      <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.accentBg, alignItems: "center", justifyContent: "center" }}>
        {kind === "merchant" || !initials ? <Feather name={kind === "merchant" ? businessIcon(name) : "user"} size={size * 0.42} color={colors.textPrimary} />
          : <Text variant="label" style={{ color: colors.textPrimary, fontSize: size * 0.34 }}>{initials}</Text>}
      </View>
    );
  }
  if (kind === "merchant") {
    const logo = companyLogo(name);
    if (logo) return <ProviderLogo logo={logo} name={name} size={size} />;
    const c = AVATAR_COLORS[COLOR_KEYS[hashKey(`color:${key.trim().toLowerCase()}`) % COLOR_KEYS.length]];
    return (
      <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.bg, alignItems: "center", justifyContent: "center" }}>
        <Feather name={businessIcon(name)} size={size * 0.42} color={c.ink} />
      </View>
    );
  }
  return (
    <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Avatar name={name} size={size} avatar={contactAvatarFor(key)} />
    </View>
  );
}
