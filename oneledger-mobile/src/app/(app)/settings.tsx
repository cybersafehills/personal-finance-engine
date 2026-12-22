import { GuideAnchor } from "@/features/guides/GuideAnchor";
import * as Linking from "expo-linking";
import { router } from "expo-router";
import { useState } from "react";
import Constants from "expo-constants";
import { Text } from "@/components/ds";
import { useLock } from "@/features/lock/LockProvider";
import { DeleteAccountRow, MenuGroup, MenuRow, MenuScreen, ProfileSummary, SignOutRow } from "@/features/settings/MenuUI";
import { useBudgetWidget } from "@/features/budget-widget/useBudgetWidget";
import { quickActionGuides } from "@/features/quick-action-guides/guides";
import { useBilling } from "@/features/plan/use-billing";
import { useHasPaidPlan } from "@/features/plan/use-paid-plan";
import { plansVisible } from "@/features/plan/visibility";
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

const SYSTEM_GUIDE_ICONS = { shortcuts: "smartphone", screens: "grid", controls: "plus-circle" } as const;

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
  const canBuyPlans = plansVisible();
  const hasPaidPlan = useHasPaidPlan(!canBuyPlans);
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
  const systemGuides = quickActionGuides();
  const budgetWidget = useBudgetWidget();
  const experienceCopy = useMobileExperienceCopy();
  const appLock = loading ? t.settings.checking : !available ? t.settings.unavailable : enabled ? t.settings.on : t.settings.off;
  const theme = t.settings.themes[preference];
  // Where the app opens sits under Appearance, so its row names both once the choice exists.
  const opens = experience.featureEnabled && experience.payAvailable ? ` · ${experienceCopy.options[experience.selected].label}` : "";
  return (
    <MenuScreen title={t.settings.title} anchor="settings">
      <GuideAnchor id="setting-profile"><ProfileSummary subtitle="email" onPress={() => router.push("/profile")} /></GuideAnchor>
      {canBuyPlans ? <PlanPreviewCard /> : null}
      <ExperienceDiscoveryCard surface="settings" />
      {message ? <Text color="attention" accessibilityRole="alert">{message}</Text> : null}
      {visibleSettingsGroups({ hasPaidPlan }).map((group) => (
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
      {systemGuides.length ? (
        <MenuGroup title={t.settings.systemActions.title}>
          {systemGuides.map((guide) => (
            <MenuRow key={guide} role="link" icon={SYSTEM_GUIDE_ICONS[guide]} label={t.settings.systemActions[guide].label} hint={t.settings.systemActions[guide].hint}
              onPress={() => router.push({ pathname: "/quick-actions/[guide]", params: { guide } })} />
          ))}
          {budgetWidget.available ? (
            <MenuRow role="link" icon="target" label={t.settings.systemActions.budget.label} hint={t.settings.systemActions.budget.hint}
              value={budgetWidget.on === null ? undefined : budgetWidget.on ? t.settings.on : t.settings.off} onPress={() => router.push("/left-to-spend")} />
          ) : null}
        </MenuGroup>
      ) : null}
      <SignOutRow />
      {/* Last on the page and apart from everything else, so it is never tapped by habit. */}
      <DeleteAccountRow onConfirm={() => router.push("/delete-account")} />
      <Text variant="caption" color="menuMuted" style={{ textAlign: "center", paddingVertical: 4 }}>{["OneLedger", Constants.expoConfig?.version].filter(Boolean).join(" ")}</Text>
      <Text variant="caption" color="menuMuted" style={{ textAlign: "center", paddingBottom: 4 }}>{COMPANY_LINE}</Text>
    </MenuScreen>
  );
}
