import type { ReactNode } from "react";
import { useWindowDimensions, View } from "react-native";

import { space } from "@/theme/tokens";

import { Card } from "./Card";
import { Text } from "./Text";

/** One labelled metric. */
export function StatTile({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <Card style={{ paddingVertical: space[3], flex: 1 }}>
      <Text variant="caption" color="textMuted">
        {label}
      </Text>
      {/* One line: an amount must never break in the middle of a number. */}
      <Text variant="title" tabular adjustsFontSizeToFit numberOfLines={1} style={{ marginTop: space[1] }}>
        {value}
      </Text>
      {hint ? (
        <Text variant="caption" color="textMuted" style={{ marginTop: 2 }}>
          {hint}
        </Text>
      ) : null}
    </Card>
  );
}

/** Two amounts side by side, or one above the other when the person uses large text. */
export function StatPair({ first, second }: { first: ReactNode; second: ReactNode }) {
  const { fontScale } = useWindowDimensions();
  const stacked = fontScale > 1.15;
  const cell = stacked ? undefined : { flex: 1 };
  return (
    <View testID="stat-pair" style={{ flexDirection: stacked ? "column" : "row", gap: space[3] }}>
      <View style={cell}>{first}</View>
      <View style={cell}>{second}</View>
    </View>
  );
}
