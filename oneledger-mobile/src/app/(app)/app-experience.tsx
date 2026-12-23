import { useMessages } from "@/i18n/messages";
import { router } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { Button, Card, Text } from "@/components/ds";
import { useAppExperience } from "@/features/app-experience/ExperienceLaunch";
import { recordDiscovery } from "@/features/app-experience/discovery";
import { saveAccountExperience, saveDeviceExperience, useExperienceSnapshot } from "@/features/app-experience/store";
import { useSession } from "@/features/auth/SessionProvider";
import { MenuGroup, MenuRow, MenuScreen } from "@/features/settings/MenuUI";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { radii, space } from "@/theme/tokens";

import { APP_EXPERIENCES, type AppExperience } from "../../../../web/shared/app-experience";
import { useMobileExperienceCopy } from "@/features/app-experience/MinimalTheme";

// Settings → Appearance → App Experience: where OneLedger opens. Classic opens
// on Home, Express opens on Pay. Changing it never changes records, plan or
// access - it only changes the start screen, from the next launch. The
// "Only this phone" switch keeps a different choice on this phone alone.
export default function AppExperienceSettings() {
  const styles = useStyles();
  const msg = useMessages();
  const COPY = useMobileExperienceCopy();
  const t = msg.insights.experienceScreen;
  const { session } = useSession();
  const userId = session?.user.id ?? null;
  const snap = useExperienceSnapshot();
  const resolved = useAppExperience();
  const [saved, setSaved] = useState<{ value: AppExperience; previous: AppExperience; device: boolean } | null>(null);
  const deviceOnly = snap.device !== "account";

  async function choose(next: AppExperience) {
    if (!userId || next === resolved.selected) return;
    const previous = resolved.selected;
    const ok = deviceOnly ? await saveDeviceExperience(userId, next) : await saveAccountExperience(userId, next);
    if (ok) {
      setSaved({ value: next, previous, device: deviceOnly });
      void recordDiscovery(userId, "completed");
    }
  }

  async function undo() {
    if (!userId || !saved) return;
    const ok = saved.device ? await saveDeviceExperience(userId, saved.previous) : await saveAccountExperience(userId, saved.previous);
    if (ok) setSaved(null);
  }

  async function setDeviceOnly(on: boolean) {
    if (!userId) return;
    setSaved(null);
    // Turning it on starts from what applies now; turning it off follows the account again.
    await saveDeviceExperience(userId, on ? resolved.selected : "account");
  }

  if (!resolved.featureEnabled) {
    return (
      <MenuScreen title={COPY.settingTitle}>
        <Text color="textSecondary">{t.unavailable}</Text>
      </MenuScreen>
    );
  }

  return (
    <MenuScreen title={COPY.settingTitle} subtitle={COPY.settingIntro}>
      <MenuGroup title={t.openOn} footer={COPY.noChange}>
        {APP_EXPERIENCES.map((id) => {
          const option = COPY.options[id];
          const selected = resolved.selected === id;
          return (
            <MenuRow
              key={id}
              role="radio"
              selected={selected}
              icon={id === "express" ? "zap" : "home"}
              label={option.label}
              hint={`${option.description} ${option.opensOn}.`}
              a11yLabel={`${option.label}. ${option.description} ${option.opensOn}.${selected ? t.selected : ""}`}
              onPress={() => void choose(id)}
            />
          );
        })}
      </MenuGroup>

      <View style={styles.previews} accessibilityLabel={t.previews}>
        {APP_EXPERIENCES.map((id) => (
          <ExperiencePreview key={id} id={id} />
        ))}
      </View>

      {saved ? (
        <Card style={styles.confirm} accessibilityLiveRegion="polite" accessibilityRole="alert">
          <Text variant="bodyStrong">
            {t.saved(saved.value === "express" ? "Pay" : "Home", saved.device)}
          </Text>
          <View style={styles.actions}>
            <Button
              label={saved.value === "express" ? t.openPayNow : t.openHomeNow}
              size="sm"
              onPress={() => router.navigate(saved.value === "express" ? "/pay" : "/")}
            />
            <Button label={t.undo} size="sm" variant="secondary" onPress={() => void undo()} />
          </View>
        </Card>
      ) : null}

      {snap.error ? (
        <Text color="attention" accessibilityRole="alert">
          {snap.error}
        </Text>
      ) : null}

      {resolved.fallbackReason ? <Text color="textSecondary">{COPY.fallback[resolved.fallbackReason]}</Text> : null}

      <MenuGroup
        title={t.thisPhone}
        footer={
          deviceOnly
            ? t.deviceFooter
            : t.accountFooter
        }
      >
        <MenuRow icon="smartphone" label={t.useDifferent} toggle={deviceOnly} onToggle={(v) => void setDeviceOnly(v)} />
      </MenuGroup>

      {/* The favourites come first under "More ways to pay" on Minimal's start screen. */}
      {resolved.selected === "express" ? (
        <MenuGroup>
          <MenuRow role="link" icon="star" label={msg.pay.favorites.title} onPress={() => router.push("/express-favorites")} />
        </MenuGroup>
      ) : null}

      <MenuGroup title={t.goodToKnow}>
        <MenuRow icon="info" label={t.neverSends} hint={COPY.handoff} />
        <MenuRow role="link" icon="help-circle" label={t.guides} onPress={() => router.push("/guides")} />
      </MenuGroup>
    </MenuScreen>
  );
}

/** A schematic preview of each start screen, drawn from the app's own tokens. Display only. */
function ExperiencePreview({ id }: { id: AppExperience }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const words = useMessages().insights;
  const option = words.experience.options[id];
  const block = (w: `${number}%`, h: number, color = colors.borderSubtle) => <View style={{ width: w, height: h, borderRadius: 4, backgroundColor: color }} />;
  return (
    <View style={styles.preview} accessible accessibilityLabel={words.experienceScreen.previewA11y(option.label, option.opensOn)}>
      <View style={styles.phone}>
        {id === "classic" ? (
          <>
            {block("60%", 8)}
            {block("100%", 28, colors.accentSolid)}
            {block("100%", 14)}
            {block("80%", 8)}
            {block("90%", 8)}
          </>
        ) : (
          <>
            {block("40%", 8)}
            <View style={styles.grid}>
              {[0, 1, 2, 3].map((i) => (
                <View key={i} style={[styles.tile, { backgroundColor: i === 0 ? colors.accentSolid : colors.borderSubtle }]} />
              ))}
            </View>
            {block("100%", 10, colors.brandAmber)}
            {block("80%", 8)}
          </>
        )}
      </View>
      <Text variant="label">{option.label}</Text>
      <Text variant="caption" color="textMuted">
        {option.opensOn}
      </Text>
    </View>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    previews: { flexDirection: "row", gap: space[3] },
    preview: { flex: 1, alignItems: "center", gap: space[1] },
    phone: {
      width: "100%",
      aspectRatio: 0.75,
      padding: space[2],
      gap: 6,
      borderRadius: radii.card,
      borderWidth: StyleSheet.hairlineWidth * 2,
      borderColor: colors.borderStrong,
      backgroundColor: colors.surface,
    },
    grid: { flexDirection: "row", flexWrap: "wrap", gap: 4 },
    tile: { width: "47%", height: 18, borderRadius: 4 },
    confirm: { gap: space[2] },
    actions: { flexDirection: "row", gap: space[2] },
  }),
);
