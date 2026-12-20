import { useCallback } from "react";
import { router } from "expo-router";
import { View } from "react-native";
import { supabase } from "@/api/supabase";
import { Button, Card, Text } from "@/components/ds";
import { useQuery } from "@/hooks/useQuery";
import { lookup, useMessages } from "@/i18n/messages";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { loadGrowthProfile } from "./profile";
import { activationTasks } from "../../../../web/shared/growth-profile";

export function GrowthHomeCard() {
  const { activeId } = useActiveSpace();
  const m = useMessages().growth.growth;
  const load = useCallback(async () => {
    if (!supabase || !activeId) return null;
    const profile = await loadGrowthProfile();
    if (!profile) return null;
    const counts = await Promise.all([
      supabase.from("accounts").select("id", { count: "exact", head: true }).eq("workspace_id", activeId).eq("is_active", true).is("archived_at", null),
      supabase.from("transactions").select("id", { count: "exact", head: true }).eq("workspace_id", activeId),
      supabase.from("budgets").select("id", { count: "exact", head: true }).eq("workspace_id", activeId).eq("status", "active"),
      supabase.from("financial_goals").select("id", { count: "exact", head: true }).eq("workspace_id", activeId).eq("status", "active"),
    ]);
    if (counts.some(c => c.error)) throw new Error("Unavailable");
    return activationTasks(profile.answers, { wallets: counts[0].count ?? 0, transactions: counts[1].count ?? 0, budgets: counts[2].count ?? 0, goals: counts[3].count ?? 0 });
  }, [activeId]);
  const { data } = useQuery(load);
  if (!data?.length) return null;
  return <Card style={{ gap: 12 }}>
    <Text variant="heading" accessibilityRole="header">{m.nextSteps}</Text>
    {data.map(task => <View key={task.route} style={{ gap: 4 }}>
      <Text variant="bodyStrong">{lookup(m.tasks, task.title) ?? task.title}</Text><Text color="textSecondary">{lookup(m.tasks, task.detail) ?? task.detail}</Text>
      <Button label={lookup(m.tasks, task.title) ?? task.title} variant="secondary" onPress={() => router.push(task.route as never)} />
    </View>)}
    <Button label={m.reviewGoals} variant="ghost" onPress={() => router.push("/growth-preferences")} />
  </Card>;
}
