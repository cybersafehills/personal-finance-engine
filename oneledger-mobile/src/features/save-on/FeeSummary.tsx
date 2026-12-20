import { StyleSheet, View } from "react-native";

import { Text } from "@/components/ds";
import { useMessages } from "@/i18n/messages";
import { makeStyles } from "@/theme/ThemeProvider";
import { radii, space } from "@/theme/tokens";

import { rwf } from "./format";

/** The same figures as the bars, as three lines: both fees, then the saving, once. */
export function FeeSummary({ oneFeeMinor, partsFeeMinor, keepMinor, parts }: { oneFeeMinor: string; partsFeeMinor: string; keepMinor: string; parts: number }) {
  const styles = useStyles();
  const words = useMessages().planning.saveOn;
  const C = words.compare;
  return (
    <View style={styles.table} accessible accessibilityLabel={C.spoken(rwf(oneFeeMinor), parts, rwf(partsFeeMinor), rwf(keepMinor))}>
      {[
        { label: C.one, value: C.fees(rwf(oneFeeMinor)) },
        { label: C.parts(parts), value: C.fees(rwf(partsFeeMinor)) },
      ].map((row) => (
        <View key={row.label} style={styles.row}>
          <Text variant="label" color="textSecondary" style={styles.label}>{row.label}</Text>
          <Text variant="label" tabular>{row.value}</Text>
        </View>
      ))}
      <View style={[styles.row, styles.total]}>
        <Text variant="bodyStrong" color="moneyPositive" style={styles.label}>{words.youSave}</Text>
        <Text variant="title" color="moneyPositive" tabular>{rwf(keepMinor)}</Text>
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => StyleSheet.create({
  table: { borderRadius: radii.control, borderWidth: 1, borderColor: c.borderSubtle, overflow: "hidden" },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", columnGap: space[2], paddingHorizontal: space[3], paddingVertical: space[2] },
  label: { flexShrink: 1 },
  total: { backgroundColor: c.moneyPositiveBg },
}));
