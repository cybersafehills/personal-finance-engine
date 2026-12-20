import { StyleSheet, View } from "react-native";

import { SegmentedControl } from "@/components/ds";
import { useSession } from "@/features/auth/SessionProvider";
import { MenuGroup } from "@/features/settings/MenuUI";

import type { AppExperience } from "../../../../web/shared/app-experience";
import { useAppExperience } from "./ExperienceLaunch";
import { saveAccountExperience, saveDeviceExperience, useExperienceSnapshot } from "./store";

const STYLES = [
  { value: "classic", label: "Classic" },
  { value: "express", label: "Minimal" },
] as const;

/**
 * The Experience section near the top of More: the Classic / Minimal switch, shown the
 * same way in both styles and never hidden by a search, so the way back is always in
 * plain sight. It writes the same App Experience choice as Settings (this phone only
 * when that is how it is saved). The theme lives on the header's own button. Hidden
 * only while App Experience is off for the account, when there is nothing to switch to.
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
    <MenuGroup title="Experience">
      <View testID="app-style-switch" style={styles.row}>
        <SegmentedControl label="App style" options={STYLES} value={resolved.selected} onChange={(v) => void chooseStyle(v)} disabled={!userId} inverse={resolved.effective === "express"} />
      </View>
    </MenuGroup>
  );
}

const styles = StyleSheet.create({ row: { padding: 8 } });
