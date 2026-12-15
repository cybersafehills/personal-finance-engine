import { useState } from "react";
import { Image, StyleSheet, View } from "react-native";

import { Text } from "@/components/ds";
import { AVATAR_COLORS } from "@/theme/tokens";

import { BUNDLED_PROVIDER_LOGOS, useProviderLogos } from "./provider-logos";

const COLOR_KEYS = Object.keys(AVATAR_COLORS) as (keyof typeof AVATAR_COLORS)[];

/** Up to two letters for the monogram: "MTN Rwanda" -> "MR", "Airtel" -> "A". */
export function monogramFor(name: string): string {
  const words = name.trim().split(/[^A-Za-z0-9]+/).filter(Boolean);
  if (words.length === 0) return "?";
  return (words.length === 1 ? words[0][0] : words[0][0] + words[1][0]).toUpperCase();
}

function hash(key: string): number {
  let n = 0;
  for (const c of key) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  return n;
}

/**
 * A provider's logo on a white tile (so any logo reads in light and dark), or a stable
 * brand-coloured monogram tile while it loads, when the provider has no logo, or when
 * the image fails. Decorative: the provider's name is always written beside it.
 */
export function ProviderLogo({ slug, name, size = 44, logo }: { slug?: string | null; name: string; size?: number; logo?: string | null }) {
  const remote = useProviderLogos();
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const palette = AVATAR_COLORS[COLOR_KEYS[hash(slug || name) % COLOR_KEYS.length]];
  const bundled = slug ? BUNDLED_PROVIDER_LOGOS[slug] : undefined;
  const uri = logo ?? (slug ? remote[slug] : undefined);
  const source = bundled ?? (uri ? { uri } : undefined);
  const radius = size * 0.28;
  return (
    <View
      testID="provider-logo"
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.tile, { width: size, height: size, borderRadius: radius, backgroundColor: palette.bg }]}
    >
      <Text variant="bodyStrong" style={{ color: palette.ink, fontSize: size * 0.38, lineHeight: size * 0.5 }} allowFontScaling={false}>{monogramFor(name)}</Text>
      {source && !failed ? (
        <View style={[StyleSheet.absoluteFill, styles.logoLayer, { opacity: loaded ? 1 : 0 }]}>
          <Image testID="provider-logo-image" source={source} onLoad={() => setLoaded(true)} onError={() => setFailed(true)} resizeMode="contain" accessibilityIgnoresInvertColors style={{ width: size * 0.74, height: size * 0.74 }} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { alignItems: "center", justifyContent: "center", overflow: "hidden" },
  // White behind the logo only once there is one, so the monogram shows while loading and on failure.
  logoLayer: { alignItems: "center", justifyContent: "center", backgroundColor: "rgb(255,255,255)" },
});
