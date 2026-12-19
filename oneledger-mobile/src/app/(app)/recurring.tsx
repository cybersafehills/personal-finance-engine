import { router } from "expo-router";
import { useCallback, useState } from "react";
import { Alert, View } from "react-native";

import { Badge, Button, Card, EmptyState, Screen, ScreenHeader, SkeletonRows, Text } from "@/components/ds";
import { monthlyTotals, monthlyTotalText, kigaliToday, matchedText, payNowRoute, recurringAmount } from "@/features/recurring/display";
import {
  deleteRecurring, listRecurring, pauseRecurring, resumeRecurring, settleRecurring, type RecurringPayment,
  undoRecurringMatch,
} from "@/features/recurring/queries";
import { useMoreFlagsState } from "@/features/more/flags-cache";
import { usePrivacy } from "@/features/privacy/PrivacyProvider";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { useQuery } from "@/hooks/useQuery";
import { space } from "@/theme/tokens";
import { dueState, dueText, scheduleLabel } from "../../../../web/shared/recurrence";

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
  const [note, setNote] = useState<string | null>(null);
  const { fullPrivacy } = usePrivacy();
  const today = kigaliToday();

  if (ready && !on) {
    return (
      <Screen>
        <ScreenHeader title="Recurring payments" />
        <EmptyState title="Recurring payments aren't available in this Space yet." />
      </Screen>
    );
  }

  const list = data ?? [];
  const sections: { title: string; items: RecurringPayment[] }[] = [
    { title: "Coming up", items: list.filter((p) => p.status === "active") },
    { title: "Paused", items: list.filter((p) => p.status === "paused") },
    { title: "Ended", items: list.filter((p) => p.status === "ended") },
  ];
  const totals = monthlyTotals(list).map(monthlyTotalText).filter((t): t is string => t !== null);

  async function act(fn: () => Promise<unknown>) {
    setNote(null);
    try { await fn(); } catch (e) { setNote(e instanceof Error ? e.message : "Something went wrong. Try again."); }
    refresh();
  }

  return (
    <Screen>
      <ScreenHeader
        title="Recurring payments"
        subtitle="OneLedger reminds you when they're due. It never pays for you."
        action={canEdit && list.length > 0 ? (
          <Button label="Add" size="sm" variant="secondary" onPress={() => router.push("/recurring-edit")} />
        ) : undefined}
      />
      {note ? <Text variant="label" color="attention" accessibilityRole="alert">{note}</Text> : null}

      {(loading && !data) || !on ? (
        <SkeletonRows count={4} label="Loading…" />
      ) : error && !data ? (
        <EmptyState
          title="Couldn't load your recurring payments. Check your connection and try again."
          action={<Button label="Try again" variant="secondary" onPress={refresh} />}
        />
      ) : list.length === 0 ? (
        <EmptyState
          variant="setup"
          title="Nothing recurring yet"
          description="Add rent, school fees, a subscription or your salary. You'll see what's due next, and it goes into your plans."
          action={canEdit ? <Button label="Add a recurring payment" onPress={() => router.push("/recurring-edit")} /> : undefined}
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
                  today={today}
                  canEdit={canEdit}
                  canPay={flags?.assistedPay === true}
                  onSettle={(action) => act(() => settleRecurring(p.id, p.nextDueDate, action))}
                  onUndoMatch={() => act(() => undoRecurringMatch(p.id))}
                  onToggle={() => act(() => (p.status === "paused" ? resumeRecurring(p, today) : pauseRecurring(p)))}
                  onDelete={() => Alert.alert(`Delete ${p.name}?`, "It stops reminding you. Payments already made are not affected.", [
                    { text: "Cancel", style: "cancel" },
                    { text: "Delete", style: "destructive", onPress: () => void act(() => deleteRecurring(p.id)) },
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

function RecurringCard({ payment: p, today, canEdit, canPay, onSettle, onUndoMatch, onToggle, onDelete }: {
  payment: RecurringPayment;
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
            {scheduleLabel(schedule)}{p.accountName ? ` · ${p.accountName}` : ""}
          </Text>
        </View>
        <Text variant="bodyStrong" tabular color={p.direction === "in" ? "moneyPositive" : undefined}>
          {fullPrivacy ? "Amount hidden" : `${p.direction === "in" ? "+" : ""}${recurringAmount(p)}`}
        </Text>
      </View>
      {p.status === "active" ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: space[2] }}>
          {late || near ? (
            <Badge variant={late ? "attention" : "accent"}>{dueText(p.nextDueDate, today, p.direction)}</Badge>
          ) : (
            <Text variant="label" color="textSecondary">{dueText(p.nextDueDate, today, p.direction)}</Text>
          )}
        </View>
      ) : (
        <Text variant="label" color="textMuted">{p.status === "paused" ? "Paused: no reminders" : "Ended"}</Text>
      )}
      {matched ? (
        <View style={{ gap: space[1] }}>
          <Text variant="caption" color="textSecondary">{matched}</Text>
          {canEdit ? (
            <Button label="That wasn't it" size="sm" variant="secondary" onPress={onUndoMatch}
              accessibilityHint={`Makes the ${p.name} due date it settled due again`} />
          ) : null}
        </View>
      ) : null}
      {canEdit ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[2] }}>
          {p.status === "active" ? (
            <>
              {pay ? (
                <Button label="Pay now" size="sm" onPress={() => router.push(pay)}
                  accessibilityHint="Prepares the payment for you to send. Come back and tap Paid once it's gone." />
              ) : null}
              <Button label={p.direction === "in" ? "Received" : "Paid"} size="sm" variant={pay ? "secondary" : "primary"} onPress={() => onSettle("paid")}
                accessibilityHint={`Marks the one due ${p.nextDueDate} as done and moves to the next date`} />
              <Button label="Skip this one" size="sm" variant="secondary" onPress={() => onSettle("skipped")} />
            </>
          ) : null}
          <Button label="Edit" size="sm" variant="secondary"
            onPress={() => router.push({ pathname: "/recurring-edit", params: { id: p.id } })} />
          {p.status !== "ended" ? (
            <Button label={p.status === "paused" ? "Resume" : "Pause"} size="sm" variant="secondary" onPress={onToggle} />
          ) : null}
          <Button label="Delete" size="sm" variant="secondary" onPress={onDelete} />
        </View>
      ) : null}
    </Card>
  );
}
