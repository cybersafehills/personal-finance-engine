import { StyleSheet, View } from "react-native";

import { SegmentedControl, Text } from "@/components/ds";
import { useSession } from "@/features/auth/SessionProvider";

import type { AppExperience } from "../../../../web/shared/app-experience";
import { useAppExperience } from "./ExperienceLaunch";
import { saveAccountExperience, saveDeviceExperience, useExperienceSnapshot } from "./store";

const STYLES = [
  { value: "classic", label: "Classic" },
  { value: "express", label: "Minimal" },
] as const;

/**
 * The App style switch at the top of More, in both Classic and Minimal
 * (09_MINIMAL_MODE.md §3.6). It writes the same App Experience choice as Settings
 * (this phone only when that is how it is saved). The theme lives on the header's
 * own button, so it is not repeated here. Hidden while App Experience is off.
 */
export function AppStyleSwitch() {
  const { session } = useSession();
  const userId = session?.user.id ?? null;
  const snap = useExperienceSnapshot();
  const resolved = useAppExperience();
  if (!resolved.featureEnabled) return null;

  async function chooseStyle(next: AppExperience) {
    if (!userId || next === resolved.selected) return;
    if (snap.device !== "account") await saveDeviceExperience(userId, next);
    else await saveAccountExperience(userId, next);
  }

  return (
    <View style={styles.row}>
      <Text variant="caption" color="textMuted">App style</Text>
      <SegmentedControl label="App style" options={STYLES} value={resolved.selected} onChange={(v) => void chooseStyle(v)} disabled={!userId} inverse={resolved.effective === "express"} />
    </View>
  );
}

const styles = StyleSheet.create({ row: { gap: 8 } });
