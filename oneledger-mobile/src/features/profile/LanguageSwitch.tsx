import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

import { PressableScale, Text } from "@/components/ds";
import { LOCALES } from "@/features/onboarding/options";
import { setLocale, useLocale } from "@/i18n";
import { useMessages } from "@/i18n/messages";
import { MIN_TOUCH_TARGET, radii, space } from "@/theme/tokens";
import { makeStyles } from "@/theme/ThemeProvider";

import type { Profile } from "./model";
import { saveRegion } from "./region";

/**
 * The language, one tap from the profile page. It saves to the account on its own, apart from
 * the page's Save: the account's language is applied at every sign-in, so changing only the
 * phone would be undone.
 */
export function LanguageSwitch({ profile, refresh }: { profile: Profile; refresh(): Promise<void> }) {
  const styles = useStyles();
  const t = useMessages();
  const locale = useLocale();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const saving = useRef(false);

  async function choose(next: string) {
    if (saving.current || next === locale) return;
    saving.current = true;
    setBusy(true);
    setError(null);
    const saved = { country: profile.country, currency: profile.currency, timezone: profile.timezone, locale: profile.locale };
    const result = await saveRegion(profile.id, { ...saved, locale: next }, saved);
    if (result.ok) {
      setLocale(next);
      await refresh();
    } else {
      setError(result.message);
    }
    saving.current = false;
    setBusy(false);
  }

  return (
    <View style={styles.wrap}>
      <View accessibilityRole="radiogroup" accessibilityLabel={t.common.language} style={styles.track}>
        {LOCALES.map((option) => {
          const on = option.value === locale;
          return (
            <PressableScale
              key={option.value}
              accessibilityRole="radio"
              accessibilityLabel={option.label}
              accessibilityState={{ selected: on, checked: on, disabled: busy }}
              disabled={busy}
              onPress={() => void choose(option.value)}
              style={[styles.option, on && styles.on]}
            >
              {/* No font family: iOS draws emoji wrongly with one. */}
              <Text allowFontScaling={false} accessibilityElementsHidden importantForAccessibility="no" style={styles.flag}>{option.mark}</Text>
              <Text variant={on ? "bodyStrong" : "label"} color={on ? "onSolid" : "textPrimary"}>{option.label}</Text>
            </PressableScale>
          );
        })}
      </View>
      {error ? <Text variant="caption" color="attention" accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  wrap: { alignItems: "center", gap: space[2] },
  track: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: space[1], padding: space[1], borderRadius: radii.pill, backgroundColor: colors.surface },
  option: { minHeight: MIN_TOUCH_TARGET, flexDirection: "row", alignItems: "center", gap: space[2], paddingHorizontal: space[4], borderRadius: radii.pill },
  on: { backgroundColor: colors.accentSolid },
  flag: { fontSize: 18, lineHeight: 24, fontFamily: undefined },
  error: { textAlign: "center" },
}));
