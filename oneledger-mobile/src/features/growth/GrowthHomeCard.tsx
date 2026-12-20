import { useCallback } from "react";
import { router } from "expo-router";
import { View } from "react-native";
import { supabase } from "@/api/supabase";
import { Button, Card, Text } from "@/components/ds";
import { DismissButton } from "@/features/banners/DismissButton";
import { useDismissed } from "@/features/banners/useDismissed";
import { useQuery } from "@/hooks/useQuery";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { loadGrowthProfile } from "./profile";
import { activationTasks } from "../../../../web/shared/growth-profile";

export function GrowthHomeCard() {
  const { activeId } = useActiveSpace();
  const { hidden, dismiss } = useDismissed("growth-next-steps");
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
  if (hidden || !data?.length) return null;
  return <Card style={{ gap: 12 }}>
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <Text variant="heading" accessibilityRole="header" style={{ flex: 1 }}>Your next steps</Text>
      <DismissButton label="Dismiss next steps" onPress={dismiss} style={{ marginVertical: -10, marginRight: -10 }} />
    </View>
    {data.map(task => <View key={task.route} style={{ gap: 4 }}>
      <Text variant="bodyStrong">{task.title}</Text><Text color="textSecondary">{task.detail}</Text>
      <Button label={task.title} variant="secondary" onPress={() => router.push(task.route as never)} />
    </View>)}
    <Button label="Review my goals and preferences" variant="ghost" onPress={() => router.push("/growth-preferences")} />
  </Card>;
}
