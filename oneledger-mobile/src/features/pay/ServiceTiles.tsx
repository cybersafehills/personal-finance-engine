import Feather from "@expo/vector-icons/Feather";
import * as Linking from "expo-linking";
import { router } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";

import { Text } from "@/components/ds";
import { useNavigationChrome } from "@/components/shell/NavigationChromeContext";
import { getPayConfigForDisplay } from "@/features/pay/config-cache";
import { launchPayAction } from "@/features/pay/launch-action";
import { actionAvailableHere, LAUNCHER_ACTIONS, LAUNCHER_LINKS, opensInApp, showUtilities, type LauncherAction } from "@/features/pay/launcher";
import { config as appConfig } from "@/lib/config";
import { radii } from "@/theme/tokens";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { useMessages } from "@/i18n/messages";

const ICONS: Partial<Record<LauncherAction["id"], "zap" | "smartphone" | "flag" | "repeat">> = { buy_electricity: "zap", buy_airtime: "smartphone", government: "flag", ekash: "repeat" };

/** Paying for a service: large rows that open the same places as the Pay sheet. */
export function ServiceTiles() {
  const styles = useStyles();
  const { colors } = useTheme();
  const config = getPayConfigForDisplay() ?? {};
  const { utilities } = useNavigationChrome();
  const m = useMessages().pay;
  const open = (action: LauncherAction) => void launchPayAction(action, config);
  const rows = [
    ...(showUtilities(config, utilities) ? [{ label: m.tiles.utilities, icon: "droplet" as const, press: () => router.push("/utilities") }] : []),
    ...LAUNCHER_ACTIONS.filter((a) => a.kind !== "native" && actionAvailableHere(a, config, utilities)).map((a) => ({ label: a.label, icon: ICONS[a.id] ?? ("grid" as const), press: () => open(a) })),
    { label: m.tiles.allCodes, icon: "grid" as const, press: () => (opensInApp(config) ? router.push("/ussd") : void Linking.openURL(`${appConfig.apiBaseUrl}${LAUNCHER_LINKS.ussd.path}`)) },
  ];
  return (
    <View style={{ gap: 10 }}>
      {rows.map((r) => (
        <Pressable key={r.label} accessibilityRole="button" accessibilityLabel={r.label} onPress={r.press} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
          <View style={styles.icon}><Feather name={r.icon} size={22} color={colors.accent} /></View>
          <Text variant="heading" style={{ flex: 1 }}>{r.label}</Text>
          <Feather name="chevron-right" size={20} color={colors.textMuted} />
        </Pressable>
      ))}
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  row: { minHeight: 76, flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 16, borderRadius: 20, borderCurve: "continuous", backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.borderSubtle },
  pressed: { backgroundColor: colors.accentBg },
  icon: { width: 48, height: 48, borderRadius: radii.pill, backgroundColor: colors.accentBg, alignItems: "center", justifyContent: "center" },
}));
