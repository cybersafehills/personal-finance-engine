import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { SegmentedControl } from "@/components/ds";
import { useSessionUserId } from "@/features/auth/SessionProvider";
import { MenuGroup } from "@/features/settings/MenuUI";
import { useMessages } from "@/i18n/messages";

import type { AppExperience } from "../../../../web/shared/app-experience";
import { useAppExperience } from "./ExperienceLaunch";
import { saveAccountExperience, saveDeviceExperience, useExperienceSnapshot } from "./store";


/**
 * Switches Classic / Minimal the way the person saved it (this phone only, or the account).
 * It answers whether the choice was kept; when it wasn't, the store has already put the old one back.
 * `next` is what holding the theme button switches to, or null when that would change nothing
 * (Minimal can't open without Pay).
 * `available` is false while App Experience is off, when there is nothing to switch to.
 */
export function useChooseAppStyle() {
  const userId = useSessionUserId();
  const snap = useExperienceSnapshot();
  const resolved = useAppExperience();
  async function choose(next: AppExperience): Promise<boolean> {
    if (!userId) return false;
    if (next === resolved.selected) return true;
    return snap.device !== "account" ? saveDeviceExperience(userId, next) : saveAccountExperience(userId, next);
  }
  const available = resolved.featureEnabled && !!userId;
  const other: AppExperience = resolved.selected === "express" ? "classic" : "express";
  return {
    available,
    selected: resolved.selected,
    minimal: resolved.effective === "express",
    choose,
    next: available && (other === "classic" || resolved.payAvailable) ? other : null,
  };
}

/**
 * The Experience section: the Classic / Minimal switch, at the top of Appearance (a choice
 * made once, so it is not on More or the Settings list). Holding the header's theme button
 * switches it too. The theme itself lives on that button.
 */
export function AppStyleSwitch({ footer, children }: { footer?: string; children?: ReactNode }) {
  const style = useChooseAppStyle();
  const t = useMessages().insights.appStyle;
  if (!useAppExperience().featureEnabled) return null;
  const options = [
    { value: "classic", label: t.classic },
    { value: "express", label: t.minimal },
  ] as const;
  return (
    <MenuGroup title={t.section} footer={footer}>
      <View testID="app-style-switch" style={styles.row}>
        <SegmentedControl label={t.switchLabel} options={options} value={style.selected} onChange={(v) => void style.choose(v)} disabled={!style.available} inverse={style.minimal} />
      </View>
      {children}
    </MenuGroup>
  );
}

const styles = StyleSheet.create({ row: { padding: 8 } });
