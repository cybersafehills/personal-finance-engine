import { router } from "expo-router";
import { useCallback, useState } from "react";
import { Alert, View } from "react-native";

import { Badge, Button, Card, EmptyState, Screen, ScreenHeader, SkeletonRows, Text } from "@/components/ds";
import { dueLabel, monthlyTotals, monthlyTotalText, kigaliToday, matchedText, payNowRoute, recurringAmount, scheduleText } from "@/features/recurring/display";
import {
  deleteRecurring, listRecurring, pauseRecurring, resumeRecurring, settleRecurring, type RecurringPayment,
  undoRecurringMatch,
} from "@/features/recurring/queries";
import { useMoreFlagsState } from "@/features/more/flags-cache";
import { ActionProblem, type Problem } from "@/features/plan/ActionProblem";
import { usePrivacy } from "@/features/privacy/PrivacyProvider";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { useQuery } from "@/hooks/useQuery";
import { useMessages } from "@/i18n/messages";
import { space } from "@/theme/tokens";
import { dueState } from "../../../../web/shared/recurrence";

// Rent, school fees, subscriptions and salary that come round again. OneLedger
// reminds and keeps the schedule; it never pays for anyone (non-custodial).
export default function Recurring() {
  const { active } = useActiveSpace();
  const { flags, ready } = useMoreFlagsState();
  const canEdit = active?.role === "owner" || active?.role === "admin" || active?.role === "member";
  // Reads nothing until the server says the feature is on for this Space.
  const on = flags?.recurring === true;
  const load = useCallback(() => (on ? listRecurring() : Promise.resolve(null)), [on]);
  const { data, loading, error, refresh } = useQuery(load, { cacheKey: "recurring-payments" });
  // Shown on the payment that was pressed, not at the top of the list.
  const [problem, setProblem] = useState<{ id: string; message: string } | null>(null);
  const { fullPrivacy } = usePrivacy();
  const today = kigaliToday();
  const w = useMessages().recurring;

  if (ready && !on) {
    return (
      <Screen>
        <ScreenHeader title={w.title} />
        <EmptyState title={w.unavailable} />
      </Screen>
    );
  }

  const list = data ?? [];
  const sections: { title: string; items: RecurringPayment[] }[] = [
    { title: w.sections.comingUp, items: list.filter((p) => p.status === "active") },
    { title: w.sections.paused, items: list.filter((p) => p.status === "paused") },
    { title: w.sections.ended, items: list.filter((p) => p.status === "ended") },
  ];
  const totals = monthlyTotals(list).map(monthlyTotalText).filter((t): t is string => t !== null);

  async function act(id: string, fn: () => Promise<unknown>) {
    setProblem(null);
    try { await fn(); } catch (e) { setProblem({ id, message: e instanceof Error ? e.message : w.somethingWrong }); }
    refresh();
  }

  return (
    <Screen>
      <ScreenHeader
        title={w.title}
        subtitle={w.subtitle}
        action={canEdit && list.length > 0 ? (
          <Button label={w.add} size="sm" variant="secondary" onPress={() => router.push("/recurring-edit")} />
        ) : undefined}
      />

      {(loading && !data) || !on ? (
        <SkeletonRows count={4} label={w.loading} />
      ) : error && !data ? (
        <EmptyState
          title={w.loadFailed}
          action={<Button label={w.tryAgain} variant="secondary" onPress={refresh} />}
        />
      ) : list.length === 0 ? (
        <EmptyState
          variant="setup"
          title={w.emptyTitle}
          description={w.emptyBody}
          action={canEdit ? <Button label={w.addOne} onPress={() => router.push("/recurring-edit")} /> : undefined}
        />
      ) : (
        <>
          {totals.length && !fullPrivacy ? (
            <Card style={{ gap: 2 }}>
              {totals.map((t) => <Text key={t} variant="label" color="textSecondary" tabular>{t}</Text>)}
            </Card>
          ) : null}
          {sections.filter((s) => s.items.length > 0).map((s) => (
            <View key={s.title} style={{ gap: space[2] }}>
              <Text variant="label" color="textMuted" accessibilityRole="header">{s.title}</Text>
              {s.items.map((p) => (
                <RecurringCard
                  key={`${active?.id}:${p.id}`}
                  payment={p}
                  problem={problem?.id === p.id ? problem : null}
                  today={today}
                  canEdit={canEdit}
                  canPay={flags?.assistedPay === true}
                  onSettle={(action) => act(p.id, () => settleRecurring(p.id, p.nextDueDate, action))}
                  onUndoMatch={() => act(p.id, () => undoRecurringMatch(p.id))}
                  onToggle={() => act(p.id, () => (p.status === "paused" ? resumeRecurring(p, today) : pauseRecurring(p)))}
                  onDelete={() => Alert.alert(w.deleteTitle(p.name), w.deleteBody, [
                    { text: w.cancel, style: "cancel" },
                    { text: w.delete, style: "destructive", onPress: () => void act(p.id, () => deleteRecurring(p.id)) },
                  ])}
                />
              ))}
            </View>
          ))}
        </>
      )}
    </Screen>
  );
}

function RecurringCard({ payment: p, problem, today, canEdit, canPay, onSettle, onUndoMatch, onToggle, onDelete }: {
  payment: RecurringPayment;
  problem: Problem | null;
  today: string;
  canEdit: boolean;
  /** Paying from OneLedger is switched on for this Space. */
  canPay: boolean;
  onSettle: (action: "paid" | "skipped") => void;
  onUndoMatch: () => void;
  onToggle: () => void;
  onDelete: () => void;
}) {
  // Like the Goals page: the eye hides amounts on Home and Plan; full privacy hides them here too.
  const { fullPrivacy } = usePrivacy();
  const w = useMessages().recurring;
  const schedule = { anchorDate: p.anchorDate, cadence: p.cadence, intervalCount: p.intervalCount };
  const state = dueState(p.nextDueDate, today).state;
  const late = p.status === "active" && state === "overdue";
  const near = p.status === "active" && (state === "today" || state === "tomorrow");
  const pay = canPay ? payNowRoute(p) : null;
  const matched = matchedText(p, today);

  return (
    <Card style={{ gap: space[2] }} testID={`recurring-${p.id}`}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: space[2] }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="bodyStrong">{p.name}</Text>
          <Text variant="caption" color="textMuted">
            {scheduleText(schedule)}{p.accountName ? ` · ${p.accountName}` : ""}
          </Text>
        </View>
        <Text variant="bodyStrong" tabular color={p.direction === "in" ? "moneyPositive" : undefined}>
          {fullPrivacy ? w.amountHidden : `${p.direction === "in" ? "+" : ""}${recurringAmount(p)}`}
        </Text>
      </View>
      {p.status === "active" ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: space[2] }}>
          {late || near ? (
            <Badge variant={late ? "attention" : "accent"}>{dueLabel(p.nextDueDate, today, p.direction)}</Badge>
          ) : (
            <Text variant="label" color="textSecondary">{dueLabel(p.nextDueDate, today, p.direction)}</Text>
          )}
        </View>
      ) : (
        <Text variant="label" color="textMuted">{p.status === "paused" ? w.pausedNoReminders : w.ended}</Text>
      )}
      {matched ? (
        <View style={{ gap: space[1] }}>
          <Text variant="caption" color="textSecondary">{matched}</Text>
          {canEdit ? (
            <Button label={w.wasntIt} size="sm" variant="secondary" onPress={onUndoMatch}
              accessibilityHint={w.wasntItHint(p.name)} />
          ) : null}
        </View>
      ) : null}
      {canEdit ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[2] }}>
          {p.status === "active" ? (
            <>
              {pay ? (
                <Button label={w.payNow} size="sm" onPress={() => router.push(pay)}
                  accessibilityHint={w.payNowHint} />
              ) : null}
              <Button label={p.direction === "in" ? w.received : w.paid} size="sm" variant={pay ? "secondary" : "primary"} onPress={() => onSettle("paid")}
                accessibilityHint={w.settleHint(p.nextDueDate)} />
              <Button label={w.skip} size="sm" variant="secondary" onPress={() => onSettle("skipped")} />
            </>
          ) : null}
          <Button label={w.edit} size="sm" variant="secondary"
            onPress={() => router.push({ pathname: "/recurring-edit", params: { id: p.id } })} />
          {p.status !== "ended" ? (
            <Button label={p.status === "paused" ? w.resume : w.pause} size="sm" variant="secondary" onPress={onToggle} />
          ) : null}
          <Button label={w.delete} size="sm" variant="secondary" onPress={onDelete} />
        </View>
      ) : null}
      <ActionProblem problem={problem} />
    </Card>
  );
}
