import { useCallback } from "react";
import { View } from "react-native";
import { Button, Card, Screen, ScreenHeader, Text } from "@/components/ds";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { useQuery } from "@/hooks/useQuery";
import { CREDIT_LABELS, COUNT_LABELS, PRICING_POLICY, PUBLIC_PLAN_IDS, formatUsd, publicPlanForStored, friendCreditsLine } from "../../../../web/shared/pricing-policy";
import { loadCredits, loadPlan } from "./queries";

/** Available even when the platform has no purchase provider. */
export function PlanOverview() {
  const { activeId } = useActiveSpace();
  const load = useCallback(async () => {
    if (!activeId) throw new Error("Choose a Space first.");
    const [plan, credits] = await Promise.all([loadPlan(activeId), loadCredits(activeId)]);
    return { plan: publicPlanForStored(plan.plan), credits };
  }, [activeId]);
  const { data, error, refresh } = useQuery(load);
  return <Screen>
    <ScreenHeader title="Plan & billing" subtitle="Your Space's plan and allowances" />
    {error ? <Button label="Refresh your plan" variant="secondary" onPress={refresh} /> : null}
    {data && <Card style={{ gap: 8 }}>
      <Text variant="title">{PRICING_POLICY[data.plan].name}</Text>
      <Text variant="bodyStrong">Monthly credits</Text>
      {data.credits?.enforced && <Text color="textMuted">Refreshes {new Date(data.credits.refresh_at).toLocaleDateString()}</Text>}
      {(Object.keys(CREDIT_LABELS) as (keyof typeof CREDIT_LABELS)[]).map(kind => <View key={kind} style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
        <Text>{CREDIT_LABELS[kind]}</Text><Text>{data.credits?.enforced ? `${data.credits.credits[kind].remaining} / ${data.credits.credits[kind].limit}` : PRICING_POLICY[data.plan].credits[kind]}</Text>
      </View>)}
      {friendCreditsLine(data.credits) ? <Text color="textMuted">{friendCreditsLine(data.credits)}</Text> : null}
    </Card>}
    <Text color="textMuted">Subscription purchases are unavailable on this device. USD list prices are shown for comparison.</Text>
    {PUBLIC_PLAN_IDS.map(id => {
      const plan = PRICING_POLICY[id];
      return <Card key={id} style={{ gap: 8 }}>
        <Text variant="title">{plan.name} · {formatUsd(plan.monthlyCents)}/month</Text>
        {(Object.keys(COUNT_LABELS) as (keyof typeof COUNT_LABELS)[]).map(kind => <View key={kind} style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}><Text>{COUNT_LABELS[kind]}</Text><Text>{plan.counts[kind] ?? "Unlimited"}</Text></View>)}
        {(Object.keys(CREDIT_LABELS) as (keyof typeof CREDIT_LABELS)[]).map(kind => <View key={kind} style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}><Text>{CREDIT_LABELS[kind]} / month</Text><Text>{plan.credits[kind]}</Text></View>)}
      </Card>;
    })}
  </Screen>;
}
