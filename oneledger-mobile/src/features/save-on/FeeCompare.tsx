import { StyleSheet, View } from "react-native";

import { Text } from "@/components/ds";
import { useMessages } from "@/i18n/messages";
import { makeStyles } from "@/theme/ThemeProvider";
import { radii, space } from "@/theme/tokens";

import { rwf } from "./format";

/** A bar's share of the one-transfer fee, as a whole percent (0 to 100). */
export function feeShare(partMinor: string, wholeMinor: string): number {
  const whole = BigInt(wholeMinor);
  if (whole <= 0n) return 0;
  const share = Number((BigInt(partMinor) * 100n) / whole);
  return Math.max(0, Math.min(100, share));
}

/**
 * The one picture Save On uses everywhere (the example, a suggestion under a payment,
 * and what has been saved): fees as one transfer against fees as parts, and what is
 * left in your pocket. Figures are always passed in; this only draws them.
 */
export function FeeCompare({
  oneFeeMinor,
  partsFeeMinor,
  keepMinor,
  parts,
  partsLabel,
  hidden = false,
}: {
  oneFeeMinor: string;
  partsFeeMinor: string;
  keepMinor: string;
  /** How many transfers the second bar stands for. */
  parts: number;
  /** Replaces "2 parts" on the second bar. */
  partsLabel?: string;
  /** Privacy mode: no figures and no bar lengths that would give them away. */
  hidden?: boolean;
}) {
  const styles = useStyles();
  const C = useMessages().planning.saveOn.compare;
  const show = (v: string) => (hidden ? "••••" : rwf(v));
  const rows = [
    { label: C.one, fee: oneFeeMinor, width: 100, tone: styles.barOne },
    { label: partsLabel ?? C.parts(parts), fee: partsFeeMinor, width: feeShare(partsFeeMinor, oneFeeMinor), tone: styles.barParts },
  ];
  return (
    <View
      style={styles.wrap}
      accessible
      accessibilityLabel={hidden ? C.spokenHidden : C.spoken(rwf(oneFeeMinor), parts, rwf(partsFeeMinor), rwf(keepMinor))}
    >
      {rows.map((row) => (
        <View key={row.label} style={styles.row}>
          <View style={styles.labels}>
            <Text variant="caption" color="textSecondary" style={styles.label}>{row.label}</Text>
            <Text variant="label" tabular>{C.fees(show(row.fee))}</Text>
          </View>
          <View style={styles.track}>
            <View style={[styles.bar, row.tone, { width: hidden ? "0%" : `${row.width}%` }]} />
          </View>
        </View>
      ))}
      <View style={styles.keep}>
        <Text variant="bodyStrong" color="moneyPositive" tabular>{C.keep(show(keepMinor))}</Text>
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => StyleSheet.create({
  wrap: { gap: space[3] },
  row: { gap: space[1] },
  labels: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", columnGap: space[2] },
  label: { flexShrink: 1 },
  track: { height: 12, borderRadius: radii.pill, backgroundColor: c.borderSubtle, overflow: "hidden" },
  bar: { height: 12, borderRadius: radii.pill },
  barOne: { backgroundColor: c.borderStrong },
  barParts: { backgroundColor: c.accent },
  keep: { alignSelf: "flex-start", backgroundColor: c.moneyPositiveBg, borderRadius: radii.pill, paddingHorizontal: space[3], paddingVertical: space[1] },
}));
