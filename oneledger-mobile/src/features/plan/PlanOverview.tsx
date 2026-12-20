import { useCallback } from "react";
import { View } from "react-native";
import { Button, Card, Screen, ScreenHeader, Text } from "@/components/ds";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { useQuery } from "@/hooks/useQuery";
import { getMessages, useMessages } from "@/i18n/messages";
import { CREDIT_LABELS, COUNT_LABELS, PRICING_POLICY, PUBLIC_PLAN_IDS, formatUsd, publicPlanForStored } from "../../../../web/shared/pricing-policy";
import { localDate } from "./dates";
import { loadCredits, loadPlan } from "./queries";

/** Available even when the platform has no purchase provider. */
export function PlanOverview() {
  const m = useMessages().growth.plan;
  const { activeId } = useActiveSpace();
  const load = useCallback(async () => {
    if (!activeId) throw new Error(getMessages().growth.plan.chooseSpace);
    const [plan, credits] = await Promise.all([loadPlan(activeId), loadCredits(activeId)]);
    return { plan: publicPlanForStored(plan.plan), credits };
  }, [activeId]);
  const { data, error, refresh } = useQuery(load);
  return <Screen>
    <ScreenHeader title={m.overviewTitle} subtitle={m.overviewSub} />
    {error ? <Button label={m.refreshPlan} variant="secondary" onPress={refresh} /> : null}
    {data && <Card style={{ gap: 8 }}>
      <Text variant="title">{data.plan === "free" ? m.free : PRICING_POLICY[data.plan].name}</Text>
      <Text variant="bodyStrong">{m.monthlyCredits}</Text>
      {data.credits?.enforced && <Text color="textMuted">{m.refreshes(localDate(data.credits.refresh_at))}</Text>}
      {(Object.keys(CREDIT_LABELS) as (keyof typeof CREDIT_LABELS)[]).map(kind => <View key={kind} style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
        <Text>{m.credits[kind]}</Text><Text>{data.credits?.enforced ? `${data.credits.credits[kind].remaining} / ${data.credits.credits[kind].limit}` : PRICING_POLICY[data.plan].credits[kind]}</Text>
      </View>)}
    </Card>}
    <Text color="textMuted">{m.noPurchases}</Text>
    {PUBLIC_PLAN_IDS.map(id => {
      const plan = PRICING_POLICY[id];
      return <Card key={id} style={{ gap: 8 }}>
        <Text variant="title">{m.pricePerMonth(id === "free" ? m.free : plan.name, formatUsd(plan.monthlyCents))}</Text>
        {(Object.keys(COUNT_LABELS) as (keyof typeof COUNT_LABELS)[]).map(kind => <View key={kind} style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}><Text>{m.counts[kind] ?? COUNT_LABELS[kind]}</Text><Text>{plan.counts[kind] ?? m.unlimited}</Text></View>)}
        {(Object.keys(CREDIT_LABELS) as (keyof typeof CREDIT_LABELS)[]).map(kind => <View key={kind} style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}><Text>{m.perMonth(m.credits[kind])}</Text><Text>{plan.credits[kind]}</Text></View>)}
      </Card>;
    })}
  </Screen>;
}
