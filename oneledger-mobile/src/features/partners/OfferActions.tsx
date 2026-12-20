import Feather from "@expo/vector-icons/Feather";
import { useState } from "react";
import { Linking, Pressable, View } from "react-native";
import { Text } from "@/components/ds";
import { useTheme } from "@/theme/ThemeProvider";
import { isExampleOffer, type PartnerOffer } from "./model";
import type { OfferLook } from "./brand";
import { offerCounts } from "./offer-counts";

/** Open a brand link in the system browser. Fictional design-review offers never leave the app. */
export async function openBrandLink(offer: PartnerOffer, url: string | undefined): Promise<boolean> {
  if (!url || isExampleOffer(offer) || !url.startsWith("https://")) return false;
  try { await Linking.openURL(url); offerCounts.visit(offer.id); return true; } catch { return false; }
}

/** The brand's call to action plus its website and app links. Always shows where the user is going. */
export function OfferActions({ offer, look }: { offer: PartnerOffer; look: OfferLook }) {
  const { colors } = useTheme();
  const example = isExampleOffer(offer);
  const [note, setNote] = useState<string | null>(null);
  const host = (() => { try { return new URL(offer.destination).host.replace(/^www\./, ""); } catch { return offer.destination; } })();
  const go = async (url: string | undefined) => {
    if (example) { setNote("This is an example destination. No external visit, redemption, payment or data sharing takes place."); return; }
    if (!(await openBrandLink(offer, url))) setNote("That link could not be opened. Try again in a moment.");
  };
  const secondary = [
    offer.website && offer.website !== offer.destination ? { key: "web", label: "Website", icon: "globe" as const, url: offer.website } : null,
    offer.appUrl ? { key: "app", label: "Get the app", icon: "smartphone" as const, url: offer.appUrl } : null,
  ].filter((x): x is NonNullable<typeof x> => !!x);
  return <View style={{ gap: 10 }}>
    <Pressable accessibilityRole="button" accessibilityLabel={example ? "Preview provider destination" : `Visit ${offer.brand}`} accessibilityHint={example ? undefined : `Opens ${host} in your browser`} onPress={() => go(offer.destination)}
      style={({ pressed }) => ({ backgroundColor: look.cta, opacity: pressed ? 0.88 : 1, minHeight: 52, borderRadius: 26, paddingHorizontal: 20, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 })}>
      <Text variant="bodyStrong" style={{ color: look.ctaText }}>{example ? "Preview provider destination" : `Visit ${offer.brand}`}</Text>
      <Feather name="external-link" size={18} color={look.ctaText}/>
    </Pressable>
    {example ? null : <Text variant="caption" color="textMuted" style={{ textAlign: "center" }}>Opens {host}</Text>}
    {secondary.length ? <View style={{ flexDirection: "row", gap: 10 }}>
      {secondary.map(link => <Pressable key={link.key} accessibilityRole="link" accessibilityLabel={`${offer.brand} ${link.label.toLowerCase()}`} onPress={() => go(link.url)}
        style={({ pressed }) => ({ flex: 1, minHeight: 44, borderRadius: 22, borderWidth: 1, borderColor: colors.borderStrong, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, opacity: pressed ? 0.7 : 1 })}>
        <Feather name={link.icon} size={16} color={colors.textPrimary}/><Text variant="label">{link.label}</Text>
      </Pressable>)}
    </View> : null}
    {note ? <Text variant="caption" color="textSecondary" accessibilityLiveRegion="polite">{note}</Text> : null}
  </View>;
}
