import { Image, View } from "react-native";

import { useMessages } from "@/i18n/messages";
import { LaunchPaletteScope, useTheme } from "@/theme/ThemeProvider";

/**
 * Black with the OneLedger mark in the middle: exactly the native splash, so everything
 * the app shows while it opens (restoring the sign-in, checking setup) looks like one
 * screen until the person's own landing page appears in their own look.
 */
export function LaunchScreen({ label }: { label?: string }) {
  const opening = useMessages().account.session.opening;
  return <LaunchPaletteScope><LaunchMark label={label ?? opening} /></LaunchPaletteScope>;
}

function LaunchMark({ label }: { label: string }) {
  const { colors } = useTheme();
  return (
    <View accessibilityLabel={label} accessible style={{ flex: 1, backgroundColor: colors.launchBackground, alignItems: "center", justifyContent: "center" }}>
      <Image source={require("../../../assets/branding/splash-logo-dark-1024.png")} style={{ width: 220, height: 220 }} resizeMode="contain" />
    </View>
  );
}
