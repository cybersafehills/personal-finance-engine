import { useCallback } from "react";
import { router, useIsFocused } from "expo-router";
import { View } from "react-native";
import { supabase } from "@/api/supabase";
import { Button, Card, Text } from "@/components/ds";
import { DismissButton } from "@/features/banners/DismissButton";
import { useDismissed } from "@/features/banners/useDismissed";
import { useShownFor } from "@/features/banners/useShownFor";
import { usePromptsQuiet } from "@/features/prompts/prompt-queue";
import { useQuery } from "@/hooks/useQuery";
import { lookup, useMessages } from "@/i18n/messages";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { loadGrowthProfile } from "./profile";
import { activationTasks } from "../../../../web/shared/growth-profile";

/** The next steps stay on Home for one minute of being seen, then leave for good. */
export const NEXT_STEPS_MS = 60_000;

export function GrowthHomeCard() {
  const { activeId } = useActiveSpace();
  const { hidden, dismiss } = useDismissed("growth-next-steps");
  const messages = useMessages();
  const m = messages.growth.growth;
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
  // Only time the person could see it counts: Home in front, with nothing over it.
  const focused = useIsFocused();
  const quiet = usePromptsQuiet();
  useShownFor("growth-next-steps", NEXT_STEPS_MS, !hidden && !!data?.length && focused && quiet, dismiss);
  if (hidden || !data?.length) return null;
  return <Card style={{ gap: 12 }}>
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <Text variant="heading" accessibilityRole="header" style={{ flex: 1 }}>{m.nextSteps}</Text>
      <DismissButton label={messages.insights.banners.nextSteps} onPress={dismiss} style={{ marginVertical: -10, marginRight: -10 }} />
    </View>
    {data.map(task => <View key={task.route} style={{ gap: 4 }}>
      <Text variant="bodyStrong">{lookup(m.tasks, task.title) ?? task.title}</Text><Text color="textSecondary">{lookup(m.tasks, task.detail) ?? task.detail}</Text>
      <Button label={lookup(m.tasks, task.title) ?? task.title} variant="secondary" onPress={() => router.push(task.route as never)} />
    </View>)}
    <Button label={m.reviewGoals} variant="ghost" onPress={() => router.push("/growth-preferences")} />
  </Card>;
}
