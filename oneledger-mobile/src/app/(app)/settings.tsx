import { Platform } from "react-native";
import { GuideAnchor } from "@/features/guides/GuideAnchor";
import * as Linking from "expo-linking";
import { router } from "expo-router";
import { useState } from "react";
import Constants from "expo-constants";
import { Text } from "@/components/ds";
import { useLock } from "@/features/lock/LockProvider";
import { DeleteAccountRow, MenuGroup, MenuRow, MenuScreen, ProfileSummary, SignOutRow } from "@/features/settings/MenuUI";
import { useBilling } from "@/features/plan/use-billing";
import { THIS_PHONE, visibleSettingsGroups, type SettingsRow } from "@/features/settings/groups";
import { TrackingStatus } from "@/features/tracking/TrackingConsole";
import { config } from "@/lib/config";
import { useTheme } from "@/theme/ThemeProvider";
import { PlanPreviewCard } from "@/features/settings/PlanPreviewCard";
import { ExperienceDiscoveryCard } from "@/features/app-experience/ExperienceDiscoveryCard";
import { useAppExperience } from "@/features/app-experience/ExperienceLaunch";
import { useMobileExperienceCopy } from "@/features/app-experience/MinimalTheme";
import { COMPANY_LINE } from "../../../../web/shared/company";
import { messagesFor, useMessages } from "@/i18n/messages";
import { LOCALE_NAMES } from "@/i18n/locales";
import { useLocale } from "@/i18n/store";

/** Always here, whatever its state; More only shows its banner while something needs doing. `divider` comes from the group. */
function TrackingRow({ divider }: { divider?: boolean }) {
  const t = useMessages().account;
  return (
    <TrackingStatus>{(model) => (
      <GuideAnchor id="setting-automatic-tracking" divider={divider} follow={() => router.push(model.route)}>
        <MenuRow role="link" icon="zap" label={t.settings.automaticTracking} valueBelow value={model.status} onPress={() => router.push(model.route)} />
      </GuideAnchor>
    )}</TrackingStatus>
  );
}

export default function Settings() {
  const { preference } = useTheme();
  useBilling();
  const { enabled, available, loading } = useLock();
  const experience = useAppExperience();
  const [message, setMessage] = useState<string | null>(null);
  const t = useMessages().account;
  async function open(row: Pick<SettingsRow, "route" | "webPath">) {
    setMessage(null);
    // The language lives in Regional preferences, which opens on its list of languages.
    if (row.route === "/regional-preferences") router.push({ pathname: row.route, params: { open: "locale" } });
    else if (row.route) router.push(row.route);
    else if (row.webPath) {
      try { await Linking.openURL(`${config.apiBaseUrl}${row.webPath}`); }
      catch { setMessage(t.menu.openBrowserFailed); }
    }
  }
  const locale = useLocale();
  const experienceCopy = useMobileExperienceCopy();
  const appLock = loading ? t.settings.checking : !available ? t.settings.unavailable : enabled ? t.settings.on : t.settings.off;
  const theme = t.settings.themes[preference];
  // Where the app opens sits under Appearance, so its row names both once the choice exists.
  const opens = experience.featureEnabled && experience.payAvailable ? ` · ${experienceCopy.options[experience.selected].label}` : "";
  return (
    <MenuScreen title={t.settings.title} anchor="settings">
      <GuideAnchor id="setting-profile"><ProfileSummary subtitle="email" onPress={() => router.push("/profile")} /></GuideAnchor>
      <PlanPreviewCard />
      <ExperienceDiscoveryCard surface="settings" />
      {message ? <Text color="attention" accessibilityRole="alert">{message}</Text> : null}
      {visibleSettingsGroups().map((group) => (
        <MenuGroup key={group.key} title={group.title}>
          {group.key === THIS_PHONE ? <TrackingRow /> : null}
          {group.rows.map((row) => (
            <GuideAnchor key={row.key} id={row.route ? `setting-${row.route.slice(1)}` : `setting-${messagesFor("en").account.settings.rows[row.key].label.toLowerCase().replace(/[^a-z0-9]+/g,"-")}`}><MenuRow role="link" icon={row.icon} label={row.label} hint={row.showDescription ? row.description : undefined}
              valueBelow
              value={row.route === "/appearance" ? `${theme}${opens}` : row.route === "/regional-preferences" ? LOCALE_NAMES[locale] : row.route === "/security" ? appLock : undefined}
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
      <SignOutRow />
      {/* Last on the page and apart from everything else, so it is never tapped by habit. */}
      <DeleteAccountRow onConfirm={() => router.push("/delete-account")} />
      <Text variant="caption" color="menuMuted" style={{ textAlign: "center", paddingVertical: 4 }}>{["OneLedger", Constants.expoConfig?.version].filter(Boolean).join(" ")}</Text>
      <Text variant="caption" color="menuMuted" style={{ textAlign: "center", paddingBottom: 4 }}>{COMPANY_LINE}</Text>
    </MenuScreen>
  );
}
