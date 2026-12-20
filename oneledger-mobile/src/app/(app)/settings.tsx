import { GuideAnchor } from "@/features/guides/GuideAnchor";
import * as Linking from "expo-linking";
import { router } from "expo-router";
import { useState } from "react";
import Constants from "expo-constants";
import { Text } from "@/components/ds";
import { useLock } from "@/features/lock/LockProvider";
import { DeleteAccountRow, MenuGroup, MenuRow, MenuScreen, ProfileSummary, SignOutRow } from "@/features/settings/MenuUI";
import { useBilling } from "@/features/plan/use-billing";
import { plansVisible } from "@/features/plan/visibility";
import { THIS_PHONE, visibleSettingsGroups, type SettingsRow } from "@/features/settings/groups";
import { TrackingStatus } from "@/features/tracking/TrackingConsole";
import { config } from "@/lib/config";
import { useTheme } from "@/theme/ThemeProvider";
import { PlanPreviewCard } from "@/features/settings/PlanPreviewCard";
import { ExperienceDiscoveryCard } from "@/features/app-experience/ExperienceDiscoveryCard";
import { useAppExperience } from "@/features/app-experience/ExperienceLaunch";
import { AppStyleSwitch } from "@/features/app-experience/AppStyleSwitch";
import { APP_EXPERIENCE_COPY } from "../../../../web/shared/app-experience";
import { COMPANY_LINE } from "../../../../web/shared/company";

/** Always here, whatever its state; More only shows its banner while something needs doing. `divider` comes from the group. */
function TrackingRow({ divider }: { divider?: boolean }) {
  return (
    <TrackingStatus>{(model) => (
      <GuideAnchor id="setting-automatic-tracking" divider={divider} follow={() => router.push(model.route)}>
        <MenuRow role="link" icon="zap" label="Automatic Tracking" valueBelow value={model.status} onPress={() => router.push(model.route)} />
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
  async function open(row: Pick<SettingsRow, "route" | "webPath">) {
    setMessage(null);
    if (row.route) router.push(row.route);
    else if (row.webPath) {
      try { await Linking.openURL(`${config.apiBaseUrl}${row.webPath}`); }
      catch { setMessage("Couldn't open your browser. Please try again."); }
    }
  }
  const appLock = loading ? "Checking…" : !available ? "Unavailable" : enabled ? "On" : "Off";
  const theme = preference === "system" ? "Automatic" : preference === "dark" ? "Dark" : "Light";
  // Where the app opens sits under Appearance, so its row names both once the choice exists.
  const opens = experience.featureEnabled && experience.payAvailable ? ` · ${APP_EXPERIENCE_COPY.options[experience.selected].label}` : "";
  return (
    <MenuScreen title="Settings">
      <GuideAnchor id="setting-profile"><ProfileSummary subtitle="email" onPress={() => router.push("/profile")} /></GuideAnchor>
      {plansVisible() ? <PlanPreviewCard /> : null}
      <ExperienceDiscoveryCard surface="settings" />
      {message ? <Text color="attention" accessibilityRole="alert">{message}</Text> : null}
      {visibleSettingsGroups().map((group) => (
        <MenuGroup key={group.title} title={group.title}>
          {group.title === THIS_PHONE ? <TrackingRow /> : null}
          {group.rows.map((row) => (
            <GuideAnchor key={row.label} id={row.route ? `setting-${row.route.slice(1)}` : `setting-${row.label.toLowerCase().replace(/[^a-z0-9]+/g,"-")}`}><MenuRow role="link" icon={row.icon} label={row.label} hint={row.showDescription ? row.description : undefined}
              valueBelow
              value={row.route === "/appearance" ? `${theme}${opens}` : row.route === "/security" ? appLock : undefined}
              external={!!row.webPath} onPress={() => void open(row)} /></GuideAnchor>
          ))}
        </MenuGroup>
      ))}
      {/* Classic / Minimal: chosen once, so it sits low (Appearance has it too). */}
      <AppStyleSwitch footer="Holding the theme button at the top also switches it." />
      <SignOutRow />
      {/* Last on the page and apart from everything else, so it is never tapped by habit. */}
      <DeleteAccountRow onConfirm={() => router.push("/delete-account")} />
      <Text variant="caption" color="menuMuted" style={{ textAlign: "center", paddingVertical: 4 }}>{["OneLedger", Constants.expoConfig?.version].filter(Boolean).join(" ")}</Text>
      <Text variant="caption" color="menuMuted" style={{ textAlign: "center", paddingBottom: 4 }}>{COMPANY_LINE}</Text>
    </MenuScreen>
  );
}
