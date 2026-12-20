import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { SegmentedControl } from "@/components/ds";
import { useSessionUserId } from "@/features/auth/SessionProvider";
import { MenuGroup } from "@/features/settings/MenuUI";

import type { AppExperience } from "../../../../web/shared/app-experience";
import { useAppExperience } from "./ExperienceLaunch";
import { saveAccountExperience, saveDeviceExperience, useExperienceSnapshot } from "./store";

const STYLES = [
  { value: "classic", label: "Classic" },
  { value: "express", label: "Minimal" },
] as const;

/**
 * Switches Classic / Minimal the way the person saved it (this phone only, or the account).
 * `toggle` flips to the other style; used by the switch and by holding the theme button.
 * `available` is false while App Experience is off, when there is nothing to switch to.
 */
export function useChooseAppStyle() {
  const userId = useSessionUserId();
  const snap = useExperienceSnapshot();
  const resolved = useAppExperience();
  async function choose(next: AppExperience) {
    if (!userId || next === resolved.selected) return;
    if (snap.device !== "account") await saveDeviceExperience(userId, next);
    else await saveAccountExperience(userId, next);
  }
  return {
    available: resolved.featureEnabled && !!userId,
    selected: resolved.selected,
    minimal: resolved.effective === "express",
    choose,
    toggle: () => choose(resolved.selected === "express" ? "classic" : "express"),
  };
}

/**
 * The Experience section: the Classic / Minimal switch. It sits at the bottom of Settings
 * and at the top of Appearance (a choice made once, so it is not on More). Holding the
 * header's theme button switches it too. The theme itself lives on that button.
 */
export function AppStyleSwitch({ footer, children }: { footer?: string; children?: ReactNode }) {
  const style = useChooseAppStyle();
  if (!useAppExperience().featureEnabled) return null;
  return (
    <MenuGroup title="Experience" footer={footer}>
      <View testID="app-style-switch" style={styles.row}>
        <SegmentedControl label="App style" options={STYLES} value={style.selected} onChange={(v) => void style.choose(v)} disabled={!style.available} inverse={style.minimal} />
      </View>
      {children}
    </MenuGroup>
  );
}

const styles = StyleSheet.create({ row: { padding: 8 } });
