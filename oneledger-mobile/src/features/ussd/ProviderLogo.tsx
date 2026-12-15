import { useState } from "react";
import { Image, StyleSheet, View } from "react-native";

import { Text } from "@/components/ds";
import { AVATAR_COLORS } from "@/theme/tokens";

import { BUNDLED_PROVIDER_LOGOS, useProviderLogos } from "./provider-logos";

const COLOR_KEYS = Object.keys(AVATAR_COLORS) as (keyof typeof AVATAR_COLORS)[];

const FILLER = new Set(["bank", "banque", "rwanda", "ltd", "plc", "limited", "of", "the", "and", "services", "service", "money", "mobile", "ussd", "rw"]);

/**
 * Up to three characters for the monogram, from the distinctive part of the name:
 * "MTN Rwanda" -> "MTN", "Bank of Kigali" -> "KI", "Access Bank" -> "AC", "I&M Bank" -> "IM".
 * Country and generic words (Rwanda, Bank, Ltd...) are skipped so providers do not collide.
 */
export function monogramFor(name: string): string {
  const all = name.trim().split(/[^A-Za-z0-9]+/).filter(Boolean);
  if (all.length === 0) return "?";
  const words = all.filter((w) => !FILLER.has(w.toLowerCase()));
  const use = words.length > 0 ? words : all;
  const first = use[0];
  if (/^[A-Z0-9]{2,4}$/.test(first)) return first.slice(0, 3);
  if (use.length === 1) return first.slice(0, 2).toUpperCase();
  return (first[0] + use[1][0]).toUpperCase();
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
      <Text variant="bodyStrong" style={{ color: palette.ink, fontSize: size * (monogramFor(name).length > 2 ? 0.3 : 0.38), lineHeight: size * 0.5 }} allowFontScaling={false}>{monogramFor(name)}</Text>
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

/** The directory provider for a mobile network, so pay screens show the same tile as the directory. */
export const NETWORK_PROVIDERS = {
  mtn: { slug: "mtn-rwanda", name: "MTN Rwanda" },
  airtel: { slug: "airtel-rwanda", name: "Airtel Rwanda" },
} as const;
