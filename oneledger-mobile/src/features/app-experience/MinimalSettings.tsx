import { StyleSheet, View } from "react-native";

import { SegmentedControl, Text } from "@/components/ds";
import { useSession } from "@/features/auth/SessionProvider";
import type { ThemePreference } from "@/theme/preference";
import { useTheme } from "@/theme/ThemeProvider";

import type { AppExperience } from "../../../../web/shared/app-experience";
import { useAppExperience } from "./ExperienceLaunch";
import { saveAccountExperience, saveDeviceExperience, useExperienceSnapshot } from "./store";

const STYLES = [
  { value: "express", label: "Minimal" },
  { value: "classic", label: "Classic" },
] as const;
const THEMES = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "Auto" },
] as const;

/**
 * The two switches at the top of More in Minimal mode (09_MINIMAL_MODE.md §3.6). App style
 * writes the same App Experience choice as Settings (this phone only when that is
 * how it is saved); Theme writes the phone's appearance setting. Nothing else changes.
 */
export function MinimalSettings() {
  const { session } = useSession();
  const userId = session?.user.id ?? null;
  const snap = useExperienceSnapshot();
  const resolved = useAppExperience();
  const { preference, setPreference } = useTheme();

  async function chooseStyle(next: AppExperience) {
    if (!userId || next === resolved.selected) return;
    if (snap.device !== "account") await saveDeviceExperience(userId, next);
    else await saveAccountExperience(userId, next);
  }

  return (
    <View style={styles.block}>
      <View style={styles.row}>
        <Text variant="caption" color="textMuted">App style</Text>
        <SegmentedControl label="App style" options={STYLES} value={resolved.selected} onChange={(v) => void chooseStyle(v)} disabled={!userId} />
      </View>
      <View style={styles.row}>
        <Text variant="caption" color="textMuted">Theme</Text>
        <SegmentedControl label="Theme" options={THEMES} value={preference} onChange={(v: ThemePreference) => setPreference(v)} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: 14 },
  row: { gap: 8 },
});
