import { GuideAnchor } from "@/features/guides/GuideAnchor";
import * as Linking from "expo-linking";
import { router } from "expo-router";
import { useState } from "react";
import Constants from "expo-constants";
import { useMoreFlagsState } from "@/features/more/flags-cache";
import { SkeletonMenu, Text } from "@/components/ds";
import { useLock } from "@/features/lock/LockProvider";
import { DeleteAccountRow, MenuGroup, MenuRow, MenuScreen, ProfileSummary, SignOutRow } from "@/features/settings/MenuUI";
import { useBilling } from "@/features/plan/use-billing";
import { plansVisible } from "@/features/plan/visibility";
import { visibleSettingsGroups, type SettingsRow } from "@/features/settings/groups";
import { config } from "@/lib/config";
import { useTheme } from "@/theme/ThemeProvider";
import { PlanPreviewCard } from "@/features/settings/PlanPreviewCard";
import { ExperienceDiscoveryCard } from "@/features/app-experience/ExperienceDiscoveryCard";
import { useAppExperience } from "@/features/app-experience/ExperienceLaunch";
import { APP_EXPERIENCE_COPY } from "../../../../web/shared/app-experience";
import { COMPANY_LINE, CONTACT_EMAIL } from "../../../../web/shared/company";

export default function Settings() {
  const { preference } = useTheme();
  useBilling();
  const { enabled, available, loading } = useLock();
  const { flags, ready } = useMoreFlagsState();
  const experience = useAppExperience();
  const [message, setMessage] = useState<string | null>(null);
  async function open(row: Pick<SettingsRow, "route" | "webPath">) {
    setMessage(null);
    if (row.route) router.push(row.route);
    else if (row.webPath) {
      try { await Linking.openURL(`${config.apiBaseUrl}${row.webPath}`); }
      catch { setMessage("Couldn't open your browser. Please try again."); }
    }
  }
  async function contact() {
    setMessage(null);
    try { await Linking.openURL(`mailto:${CONTACT_EMAIL}`); }
    catch { setMessage(`No mail app is set up. Write to ${CONTACT_EMAIL}.`); }
  }
  return (
    <MenuScreen title="Settings">
      <ProfileSummary subtitle="email" onPress={() => router.push("/profile")} />
      {plansVisible() ? <PlanPreviewCard /> : null}
      <ExperienceDiscoveryCard surface="settings" />
      {message ? <Text color="attention" accessibilityRole="alert">{message}</Text> : null}
      {!ready ? <SkeletonMenu testID="settings-skeleton" groups={[5, 2, 2, 2, 5]} /> : null}
      {ready ? visibleSettingsGroups(flags ?? null).map((group) => (
        <MenuGroup key={group.title} title={group.title}>
          {group.rows.map((row) => (
            <GuideAnchor key={row.label} id={row.route ? `setting-${row.route.slice(1)}` : `setting-${row.label.toLowerCase().replace(/[^a-z0-9]+/g,"-")}`}><MenuRow role="link" icon={row.icon} label={row.label} hint={row.showDescription ? row.description : undefined}
              valueBelow
              value={row.route === "/appearance" ? `${preference === "system" ? "Automatic" : preference === "dark" ? "Dark" : "Light"}${experience.featureEnabled && experience.payAvailable ? ` · ${APP_EXPERIENCE_COPY.options[experience.selected].label}` : ""}` : row.route === "/security" ? (loading ? "Checking…" : !available ? "Unavailable" : enabled ? "On" : "Off") : undefined}
              external={!!row.webPath} onPress={() => void open(row)} /></GuideAnchor>
          ))}
        </MenuGroup>
      )) : null}
      {__DEV__ ? <MenuGroup title="Test build"><MenuRow role="link" icon="map" label="Preview the new welcome journey" onPress={() => router.push("/journey-preview")} /></MenuGroup> : null}
      <MenuGroup title="Support">
        <MenuRow role="link" icon="help-circle" label="Guides & help" onPress={() => router.push("/guides")} />
        <MenuRow role="link" icon="mail" label="Contact us" hint={CONTACT_EMAIL} external onPress={() => void contact()} />
      </MenuGroup>
      <SignOutRow />
      {/* Last on the page and apart from everything else, so it is never tapped by habit. */}
      <DeleteAccountRow onConfirm={() => router.push("/delete-account")} />
      <Text variant="caption" color="menuMuted" style={{ textAlign: "center", paddingVertical: 4 }}>{["OneLedger", Constants.expoConfig?.version].filter(Boolean).join(" ")}</Text>
      <Text variant="caption" color="menuMuted" style={{ textAlign: "center", paddingBottom: 4 }}>{COMPANY_LINE}</Text>
    </MenuScreen>
  );
}
