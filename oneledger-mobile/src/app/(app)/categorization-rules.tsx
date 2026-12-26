import { useMessages } from "@/i18n/messages";
import { useCallback, useRef, useState } from "react";
import { View } from "react-native";

import { fetchRules, setRuleActive } from "@/api/mobile-api";
import { Badge, Button, Card, EmptyState, Screen, ScreenHeader, Text } from "@/components/ds";
import { ActionProblem, type Problem } from "@/features/plan/ActionProblem";
import type { Rule } from "@/features/rules/types";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { useQuery } from "@/hooks/useQuery";
import { space } from "@/theme/tokens";

// The rules that automatically categorize transactions in this Space, in the
// order they are checked. Each rule's sentence comes from the server (the web's
// own wording). You can pause or resume a rule here; creating, editing,
// reordering and applying to history stay on the web.
export default function CategorizationRules() {
  const msg = useMessages();
  const t = msg.activity.rules;
  const { active } = useActiveSpace();
  const load = useCallback(() => fetchRules(), []);
  const { data, loading, refresh } = useQuery(load);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [problem, setProblem] = useState<(Problem & { ruleId: string }) | null>(null);
  // A ref, not state, so a double tap cannot start two writes before a render.
  const inFlight = useRef(false);

  async function toggle(rule: Rule) {
    if (inFlight.current || !active) return;
    inFlight.current = true;
    setBusyId(rule.id);
    setProblem(null);
    try {
      const result = await setRuleActive(active.id, rule.id, !rule.active);
      if (!result.ok) setProblem({ ruleId: rule.id, message: result.message, plan: result.plan });
      refresh(); // the server is the truth either way
    } finally {
      inFlight.current = false;
      setBusyId(null);
    }
  }

  return (
    <Screen>
      <ScreenHeader title={t.title} subtitle={t.subtitle} />

      {loading && !data ? (
        <Text variant="label" color="textMuted">
          {msg.common.loading}
        </Text>
      ) : data && !data.ok ? (
        <EmptyState
          title={data.message}
          action={
            data.reason === "unavailable" ? undefined : (
              <Button label={msg.common.tryAgain} variant="secondary" onPress={refresh} />
            )
          }
        />
      ) : data && data.rules.length === 0 ? (
        <EmptyState
          variant="setup"
          title={t.none}
          description={t.noneDetail}
        />
      ) : data ? (
        data.rules.map((rule) => (
          <Card key={rule.id} style={{ gap: space[2] }}>
            <View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: space[2] }}>
              <View style={{ flexShrink: 1, gap: space[1] }}>
                <Text variant="bodyStrong">{t.server(rule.title)}</Text>
                <Text variant="label" color="textSecondary">
                  {msg.activity.categoryName(rule.categoryLabel)}
                </Text>
              </View>
              {!rule.active ? <Badge variant="attention">{t.paused}</Badge> : null}
            </View>
            <Text variant="caption" color="textMuted">
              {rule.summary}
            </Text>
            <Text variant="caption" color="textMuted">
              {[rule.originLabel, rule.scopeLabel, rule.matchedLabel].flatMap((label) => (label ? [t.server(label)] : [])).join(" · ")}
            </Text>
            <ActionProblem problem={problem?.ruleId === rule.id ? problem : null} />
            <Button
              label={rule.active ? t.pause : t.resume}
              variant="secondary"
              loading={busyId === rule.id}
              disabled={busyId !== null || !active}
              onPress={() => toggle(rule)}
              accessibilityLabel={(rule.active ? t.pauseRule : t.resumeRule)(t.server(rule.title))}
            />
          </Card>
        ))
      ) : null}
    </Screen>
  );
}
