import Feather from "@expo/vector-icons/Feather";
import type { ReactNode } from "react";
import { Image, Text as NativeText, View } from "react-native";

import { fonts } from "@/theme/typography";
import { useTheme } from "@/theme/ThemeProvider";

import { institutionInitials, walletLogo, type InstitutionKey } from "../../../../web/shared/institutions";
import { PROVIDER_LOGOS } from "./provider-logos";

// The one place a bank, telecom or public-service logo is drawn. Always
// decorative: the institution's name is written next to it, so a screen reader
// is not told it twice.

function Tile({ size, backgroundColor, outlined = false, children }: { size: number; backgroundColor: string; outlined?: boolean; children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: size, height: size, borderRadius: Math.round(size * 0.27), borderCurve: "continuous", overflow: "hidden",
        alignItems: "center", justifyContent: "center", backgroundColor,
        // White artwork needs an edge on a white card.
        borderWidth: outlined ? 1 : 0, borderColor: colors.borderSubtle,
      }}
    >
      {children}
    </View>
  );
}

function LogoTile({ logo, size }: { logo: InstitutionKey; size: number }) {
  const { colors } = useTheme();
  return (
    <Tile size={size} backgroundColor={colors.surface} outlined>
      <Image source={PROVIDER_LOGOS[logo]} style={{ width: size, height: size }} testID={`logo-${logo}`} />
    </Tile>
  );
}

/** A directory provider's logo, or its initials when there is no artwork for it. */
export function ProviderLogo({ logo, name, size = 44 }: {
  /** From `providerLogo` or `serviceLogo`. */
  logo: InstitutionKey | null;
  name: string;
  size?: number;
}) {
  const { colors } = useTheme();
  if (logo) return <LogoTile logo={logo} size={size} />;
  return (
    <Tile size={size} backgroundColor={colors.accentBg}>
      <NativeText allowFontScaling={false} style={{ fontFamily: fonts.semibold, fontSize: Math.round(size * 0.34), color: colors.accent }}>
        {institutionInitials(name)}
      </NativeText>
    </Tile>
  );
}

/** A wallet's logo, or a plain icon when its provider has none (cash, an unnamed bank). */
export function WalletLogo({ provider, name, size = 40 }: { provider: string | null | undefined; name: string; size?: number }) {
  const { colors } = useTheme();
  const logo = walletLogo(provider, name);
  if (logo) return <LogoTile logo={logo} size={size} />;
  return (
    <Tile size={size} backgroundColor={colors.accentBg}>
      <Feather name={provider === "cash" ? "dollar-sign" : "credit-card"} size={Math.round(size * 0.46)} color={colors.accent} />
    </Tile>
  );
}
