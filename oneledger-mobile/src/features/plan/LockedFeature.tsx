// A feature the Space's plan doesn't include: what it is, what it would show, the cheapest plan that
// has it, and one way to compare plans. Shown in place of the feature; the user's own data is never
// hidden by it.
import { StyleSheet, View } from "react-native";

import { Card, Text } from "@/components/ds";
import { useMessages } from "@/i18n";
import { SeePlans } from "./ActionProblem";
import { planLabel, type Plan } from "../../../../web/shared/plans";

export function LockedFeature({
  description,
  includes,
  nextPlan,
}: {
  description: string;
  includes: readonly string[];
  nextPlan: Plan | null;
}) {
  const w = useMessages().paid.locked;
  return (
    <Card>
        <Text variant="bodyStrong">{description}</Text>
        <View style={styles.list}>
          {includes.map((item) => <Text key={item} variant="caption">{`· ${item}`}</Text>)}
        </View>
        <Text variant="caption" color="textSecondary">
          {nextPlan ? w.includedFrom(planLabel(nextPlan)) : w.notIncluded}
        </Text>
        <SeePlans />
    </Card>
  );
}

const styles = StyleSheet.create({ list: { gap: 4, marginVertical: 8 } });
