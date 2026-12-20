import { useMessages } from "@/i18n/messages";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { Text } from "@/components/ds";
import { PhoneAlerts } from "@/features/push/PhoneAlerts";
import { MenuGroup, MenuRow } from "@/features/settings/MenuUI";
import { pushOffered } from "@/features/push/push";
import { useQuery } from "@/hooks/useQuery";
import { useTheme } from "@/theme/ThemeProvider";
import { radii, space } from "@/theme/tokens";

import {
  getEngagementSettings,
  nextPrivacy,
  settingsSummary,
  steppedQuietTime,
  PRIVACY_HINT,
  PRIVACY_LABEL,
  updateEngagementSettings,
  type EngagementPatch,
} from "./engagement-settings";

/** One closed row on the Notifications page; everything else appears when it is opened.
 * Tips, Fold, lock-screen privacy and quiet hours. Security and payment alerts are not affected by these. */
export function EngagementSettings() {
  const { data, error, refresh } = useQuery(getEngagementSettings);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const t = useMessages().insights.engagement;

  async function save(patch: EngagementPatch) {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      await updateEngagementSettings(patch);
      refresh();
    } catch {
      setMessage(t.saveFailed);
    } finally {
      setBusy(false);
    }
  }

  const s = data;
  const disabled = busy || s === null;
  return (
    <>
      <MenuGroup
        footer={!open ? undefined : message ?? error ?? `${pushOffered ? t.alwaysPush : t.alwaysInbox}${s?.quietHoursEnabled ? t.tapTime(s.timezone) : ""}`}
      >
        <MenuRow icon="sliders" label={t.settings} hint={settingsSummary(s)} expanded={open} onPress={() => setOpen(!open)} />
        {open ? <MenuRow icon="sun" label={t.tips} toggle={!!s?.engagementEnabled} toggleDisabled={disabled}
          onToggle={(next) => save({ engagementEnabled: next })} /> : null}
        {open && pushOffered ? <MenuRow icon="smartphone" label={t.tipsPhone} toggle={!!s?.engagementPushEnabled}
          toggleDisabled={disabled || !s?.engagementEnabled}
          onToggle={(next) => save({ engagementPushEnabled: next })} /> : null}
        {open ? <MenuRow icon="message-circle" label={t.fold} toggle={!!s?.foldEnabled} toggleDisabled={disabled}
          onToggle={(next) => save({ foldEnabled: next })} /> : null}
        {open ? <MenuRow icon="moon" label={t.quiet} toggle={!!s?.quietHoursEnabled} toggleDisabled={disabled}
          onToggle={(next) => save({ quietHoursEnabled: next })} /> : null}
        {open && s?.quietHoursEnabled ? <View style={styles.times}>
          <Time label={t.from} spoken={t.quietStart} value={s.quietStart} disabled={busy}
            onPress={() => save({ quietStart: steppedQuietTime(s.quietStart, s.quietEnd) })} />
          <Time label={t.until} spoken={t.quietEnd} value={s.quietEnd} disabled={busy}
            onPress={() => save({ quietEnd: steppedQuietTime(s.quietEnd, s.quietStart) })} />
        </View> : null}
      </MenuGroup>
      {open && pushOffered ? <PhoneAlerts /> : null}
      {open && pushOffered ? <MenuGroup footer={s ? PRIVACY_HINT[s.pushPrivacy] : undefined}>
        <MenuRow icon="lock" label={t.lockDetail} value={s ? PRIVACY_LABEL[s.pushPrivacy] : "…"}
          onPress={s && !busy ? () => save({ pushPrivacy: nextPrivacy(s.pushPrivacy) }) : undefined} />
      </MenuGroup> : null}
    </>
  );
}

/** Both quiet-hour edges share one line, so they read as one range. */
function Time({ label, spoken, value, disabled, onPress }: { label: string; spoken: string; value: string; disabled: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  const t = useMessages().insights.engagement;
  return <Pressable accessibilityRole="button" accessibilityLabel={spoken} accessibilityValue={{ text: value }} accessibilityHint={t.hourHint}
    disabled={disabled} onPress={onPress} style={({ pressed }) => [styles.time, { backgroundColor: pressed ? colors.accentBg : colors.menuCanvas }]}>
    <Text variant="label" color="textMuted">{label}</Text>
    <Text variant="bodyStrong">{value}</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  times: { flexDirection: "row", gap: space[2], paddingLeft: 66, paddingRight: 18, paddingTop: 14, paddingBottom: 16 },
  time: { flex: 1, minHeight: 44, flexDirection: "row", flexWrap: "wrap", alignItems: "center", alignContent: "center", justifyContent: "space-between", columnGap: space[2], paddingHorizontal: space[3], borderRadius: radii.control },
});
