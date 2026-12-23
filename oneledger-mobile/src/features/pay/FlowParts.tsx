import { ContactAvatar } from "@/features/profile/ContactAvatar";
import Feather from "@expo/vector-icons/Feather";
import { StyleSheet, useWindowDimensions, View } from "react-native";

import { Card, Text } from "@/components/ds";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { radii, space } from "@/theme/tokens";
import { MAX_FONT_SCALE } from "@/theme/typography";
import { useMessages } from "@/i18n/messages";

// The pieces every payment screen shares, so review, status, scan and "pay again"
// read as one flow. None of them carries Fold or a success tick: these sit where
// money is being checked.

/** Where you are in a payment. Numbers only: reaching a step proves nothing about the money. */
export function StepTrail({ current }: { current: 1 | 2 | 3 }) {
  const styles = useStyles();
  const m = useMessages().pay;
  const steps = m.flow.steps;
  return (
    <View style={styles.trail} accessible accessibilityLabel={m.flow.stepOf(current, steps[current - 1])}>
      {steps.map((label, i) => {
        const here = i + 1 === current;
        const reached = i + 1 <= current;
        return (
          <View key={label} style={styles.trailItem}>
            <View style={[styles.trailBar, reached && styles.trailBarOn]} />
            <Text variant="caption" color={here ? "textPrimary" : "textMuted"}>{`${i + 1}. ${label}`}</Text>
          </View>
        );
      })}
    </View>
  );
}

/** Initials for a name, or nothing when there is no letter to use. */
export function initialsOf(name: string): string {
  return name.trim().split(/\s+/).map((w) => w.match(/\p{L}/u)?.[0] ?? "").join("").slice(0, 2).toUpperCase();
}

/** Who is being paid: the first thing to check, with the full number under the name. */
export function Payee({ name, detail, merchant = false, bill = false }: { name: string; detail?: string | null; merchant?: boolean; /** A utility, not a person: never drawn with a face. */ bill?: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const initials = initialsOf(name);
  return (
    <View style={styles.payee}>
      {merchant || bill || !initials ? (
        <View style={styles.avatar} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Feather name={merchant ? "shopping-bag" : bill ? "file-text" : "user"} size={20} color={colors.accent} />
        </View>
      ) : <ContactAvatar name={name} size={48} />}
      <View style={styles.grow}>
        <Text variant="heading">{name}</Text>
        {detail ? <Text variant="body" color="textSecondary" tabular selectable>{detail}</Text> : null}
      </View>
    </View>
  );
}

/**
 * The type size at which the whole code fits one line: a bold digit is about 0.64 of
 * its size wide. Worked out rather than left to the platform, which may cut it off.
 */
export function dialCodeSize(code: string, windowWidth: number, fontScale: number): number {
  const room = Math.min(windowWidth, 480) - 68;
  const scale = Math.min(Math.max(fontScale, 1), MAX_FONT_SCALE);
  return Math.max(11, Math.min(22, Math.floor(room / (Math.max(code.length, 1) * 0.64 * scale))));
}

/** The code, large, for dialling by hand when the phone didn't (some iPhones won't). */
export function DialCode({ code }: { code: string }) {
  const styles = useStyles();
  const { width, fontScale } = useWindowDimensions();
  const size = dialCodeSize(code, width, fontScale);
  const m = useMessages().pay;
  return (
    <View style={styles.code}>
      <Text variant="caption" color="textMuted">{m.flow.codeToDial}</Text>
      <Text variant="title" tabular selectable adjustsFontSizeToFit minimumFontScale={0.5} numberOfLines={1} style={[styles.code1, { fontSize: size, lineHeight: Math.round(size * 1.4) }]} accessibilityLabel={m.flow.codeToDialValue(code)}>
        {code}
      </Text>
    </View>
  );
}

/** The same promise, the same way, wherever a payment is handed to the phone. */
export function SafetyNote({ children }: { children: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={styles.safety}>
      <Feather name="shield" size={18} color={colors.accent} />
      <Text variant="caption" color="textSecondary" style={styles.grow}>{children}</Text>
    </View>
  );
}

/** A titled group of fields. */
export function FormSection({ title, children }: { title: string; children: React.ReactNode }) {
  const styles = useStyles();
  return (
    <Card style={styles.section}>
      <Text variant="heading" accessibilityRole="header">{title}</Text>
      {children}
    </Card>
  );
}

const useStyles = makeStyles((c) => StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  centre: { textAlign: "center" },
  // A dial code is read as one piece, so it shrinks to fit rather than dropping its "#".
  code1: { alignSelf: "stretch", textAlign: "center" },
  trail: { flexDirection: "row", gap: space[2] },
  trailItem: { flex: 1, gap: space[1] },
  trailBar: { height: 4, borderRadius: 2, backgroundColor: c.borderSubtle },
  trailBarOn: { backgroundColor: c.accent },
  payee: { flexDirection: "row", alignItems: "center", gap: space[3] },
  avatar: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: c.accentBg },
  code: { alignItems: "center", gap: space[1], padding: space[4], borderRadius: radii.card, borderWidth: 1.5, borderStyle: "dashed", borderColor: c.borderStrong, backgroundColor: c.background },
  safety: { flexDirection: "row", gap: space[3], padding: space[3], borderRadius: radii.control, backgroundColor: c.accentBg },
  section: { gap: space[3], paddingVertical: space[4] },
}));
