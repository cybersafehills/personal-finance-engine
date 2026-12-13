import { Platform } from "react-native";
import { GuideAnchor } from "@/features/guides/GuideAnchor";
import * as Linking from "expo-linking";
import { router } from "expo-router";
import { useState } from "react";
import Constants from "expo-constants";
import { useMoreFlags } from "@/features/more/flags-cache";
import { Text } from "@/components/ds";
import { useLock } from "@/features/lock/LockProvider";
import { DeleteAccountRow, MenuGroup, MenuRow, MenuScreen, ProfileSummary, SignOutRow } from "@/features/settings/MenuUI";
import { visibleSettingsGroups, type SettingsRow } from "@/features/settings/groups";
import { config } from "@/lib/config";
import { useTheme } from "@/theme/ThemeProvider";
import { PlanPreviewCard } from "@/features/settings/PlanPreviewCard";
import { COMPANY_LINE } from "../../../../web/shared/company";

export default function Settings() {
  const { preference } = useTheme();
  const { enabled, available, loading } = useLock();
  const flags = useMoreFlags();
  const [message, setMessage] = useState<string | null>(null);
  async function open(row: Pick<SettingsRow, "route" | "webPath">) {
    setMessage(null);
    if (row.route) router.push(row.route);
    else if (row.webPath) {
      try { await Linking.openURL(`${config.apiBaseUrl}${row.webPath}`); }
      catch { setMessage("Couldn't open your browser. Please try again."); }
    }
  }
  return (
    <MenuScreen title="Settings">
      <ProfileSummary subtitle="email" onPress={() => router.push("/profile")} />
      <PlanPreviewCard />
      {message ? <Text color="attention" accessibilityRole="alert">{message}</Text> : null}
      {visibleSettingsGroups(flags ?? null).map((group) => (
        <MenuGroup key={group.title} title={group.title}>
          {group.rows.map((row) => (
            <GuideAnchor key={row.label} id={row.route ? `setting-${row.route.slice(1)}` : `setting-${row.label.toLowerCase().replace(/[^a-z0-9]+/g,"-")}`}><MenuRow role="link" icon={row.icon} label={row.label} hint={row.showDescription ? row.description : undefined}
              valueBelow
              value={row.route === "/appearance" ? (preference === "system" ? "Automatic" : preference === "dark" ? "Dark" : "Light") : row.route === "/security" ? (loading ? "Checking…" : !available ? "Unavailable" : enabled ? "On" : "Off") : undefined}
              external={!!row.webPath} onPress={() => void open(row)} /></GuideAnchor>
          ))}
        </MenuGroup>
      ))}
      {Platform.OS === "ios" && Constants.expoConfig?.extra?.iosSystemActions === true && (
        <MenuGroup title="Widgets & quick actions">
          <MenuRow icon="smartphone" label="App shortcuts" hint="Hold the OneLedger icon or find OneLedger in Shortcuts. On supported phones, assign a shortcut in Settings › Action Button." />
          {Number.parseInt(String(Platform.Version), 10) >= 17 && (
            <MenuRow icon="grid" label="Home and Lock Screens" hint="Edit your Home Screen or customise the Lock Screen. Add a OneLedger widget and edit it to choose a primary action. No amounts are shown." />
          )}
          {Number.parseInt(String(Platform.Version), 10) >= 18 && (
            <MenuRow icon="plus-circle" label="Controls" hint="In Control Center, touch and hold, then choose Add a Control and search for OneLedger. You can also replace a Lock Screen control when customising it." />
          )}
        </MenuGroup>
      )}
      <MenuGroup title="Support"><MenuRow role="link" icon="help-circle" label="Guides & help" onPress={() => router.push("/guides")} /></MenuGroup>
      <SignOutRow />
      {/* Last on the page and apart from everything else, so it is never tapped by habit. */}
      <DeleteAccountRow onConfirm={() => router.push("/delete-account")} />
      <Text variant="caption" color="menuMuted" style={{ textAlign: "center", paddingVertical: 4 }}>{["OneLedger", Constants.expoConfig?.version].filter(Boolean).join(" ")}</Text>
      <Text variant="caption" color="menuMuted" style={{ textAlign: "center", paddingBottom: 4 }}>{COMPANY_LINE}</Text>
    </MenuScreen>
  );
}
