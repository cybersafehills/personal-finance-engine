// A feature the Space's plan doesn't include: what it is, what it would show, the cheapest plan that
// has it, and one way to compare plans. Shown in place of the feature; the user's own data is never
// hidden by it. The "See plans" action appears only when plans are visible (the pricing hold).
import { router } from "expo-router";
import { StyleSheet, View } from "react-native";

import { Button, Card, Text } from "@/components/ds";
import { planLabel, type Plan } from "../../../../web/shared/plans";
import { plansVisible } from "./visibility";

export function LockedFeature({
  description,
  includes,
  nextPlan,
}: {
  description: string;
  includes: readonly string[];
  nextPlan: Plan | null;
}) {
  return (
    <Card>
        <Text variant="bodyStrong">{description}</Text>
        <View style={styles.list}>
          {includes.map((item) => <Text key={item} variant="caption">{`· ${item}`}</Text>)}
        </View>
        <Text variant="caption" color="textSecondary">
          {nextPlan ? `Included from the ${planLabel(nextPlan)} plan.` : "Not included in any plan at the moment."}
        </Text>
        {plansVisible() ? (
          <Button label="See plans" variant="secondary" onPress={() => router.push("/plan-billing")} />
        ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({ list: { gap: 4, marginVertical: 8 } });
