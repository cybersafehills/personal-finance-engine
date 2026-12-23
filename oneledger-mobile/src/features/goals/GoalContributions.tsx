import { useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";

import { getMessages, useMessages } from "@/i18n/messages";
import { amountText } from "@/features/bills/server-words";
import { Button, Text, TextField } from "@/components/ds";
import { usePrivacy } from "@/features/privacy/PrivacyProvider";
import { useQuery } from "@/hooks/useQuery";
import { amountKeyboard, amountReading, amountRefusal } from "@/lib/amount-input";
import { kigaliDateKey } from "@/lib/kigali-time";
import { getNewId } from "@/offline/ids";
import { space } from "@/theme/tokens";
import {
  clearPendingContribution, contributionMinor, loadGoalContributions, restorePendingContribution,
  saveGoalContribution, storePendingContribution, type ContributionRequest,
} from "./contributions";
import { RemoveContributionControl } from "./GoalManagement";
import { dayLabel } from "./display";
import type { Goal } from "./types";

function today() {
  return kigaliDateKey(new Date().toISOString());
}

function validDate(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today() || date < "0001-01-01") return false;
  const value = new Date(`${date}T00:00:00Z`);
  return Number.isFinite(value.getTime()) && value.toISOString().startsWith(date);
}

export function GoalContributions({ goal, workspaceId, userId, canContribute, canManage = false, onSaved }: {
  goal: Goal;
  workspaceId: string;
  userId: string;
  canContribute: boolean;
  canManage?: boolean;
  onSaved(): void;
}) {
  const { fullPrivacy } = usePrivacy();
  const m = useMessages();
  const words = m.planning.goals;
  const [editing, setEditing] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(today);
  const [status, setStatus] = useState<"idle" | "saving" | "retry">("idle");
  const [storage, setStorage] = useState<"loading" | "available" | "unavailable">("loading");
  const [message, setMessage] = useState<string | null>(null);
  const pending = useRef<ContributionRequest | null>(null);
  const [pendingAmount, setPendingAmount] = useState<bigint | null>(null);
  const inFlight = useRef(false);
  const load = useCallback(() => historyOpen ? loadGoalContributions(workspaceId, goal.id) : Promise.resolve([]), [goal.id, historyOpen, workspaceId]);
  const history = useQuery(load, historyOpen ? "history" : "closed");

  useEffect(() => {
    let current = true;
    const scope = { userId, workspaceId, goalId: goal.id };
    void restorePendingContribution(scope, goal.currency).then((draft) => {
      if (!current) return;
      pending.current = draft;
      if (draft) {
        setEditing(true);
        setStatus("retry");
        setDate(draft.date);
        setPendingAmount(draft.amount);
        setMessage(getMessages().planning.goals.pendingContribution);
      }
      setStorage("available");
    }).catch(() => { if (current) setStorage("unavailable"); });
    return () => { current = false; };
  }, [goal.currency, goal.id, userId, workspaceId]);

  async function save() {
    if (inFlight.current) return;
    let request = pending.current;
    if (!request) {
      const minor = contributionMinor(amount, goal.currency);
      if (minor === null) {
        setMessage(amountRefusal(amount, goal.currency, words.amountInvalid(goal.currency)));
        return;
      }
      if (!validDate(date)) {
        setMessage(words.dateInvalid);
        return;
      }
      request = { id: getNewId(), userId, workspaceId, goalId: goal.id, currency: goal.currency, amount: minor, date };
    }

    inFlight.current = true;
    setStatus("saving");
    setMessage(null);
    if (!pending.current) {
      try {
        await storePendingContribution(request);
        pending.current = request;
        setPendingAmount(request.amount);
      } catch {
        inFlight.current = false;
        setStatus("idle");
        setMessage(words.prepareFailed);
        return;
      }
    }
    const result = await saveGoalContribution(request);
    if (result === "retry") {
      inFlight.current = false;
      setStatus("retry");
      setMessage(words.saveUnconfirmed);
      return;
    }

    try {
      await clearPendingContribution(request);
    } catch {
      inFlight.current = false;
      setStatus("retry");
      setMessage(result === "saved" ? words.recordedClearPending : words.clearPendingFailed);
      if (result === "saved") onSaved();
      return;
    }
    inFlight.current = false;
    pending.current = null;
    setPendingAmount(null);
    setStatus("idle");
    if (result === "denied") {
      setMessage(words.recordDenied);
      return;
    }

    setEditing(false);
    setAmount("");
    setMessage(words.recorded);
    onSaved();
    if (historyOpen) history.refresh();
  }

  return (
    <View style={{ gap: space[2] }}>
      {storage === "unavailable" && canContribute ? <Text>{words.pendingUnreadable}</Text> : null}
      {storage === "available" && (canContribute || status !== "idle") && editing ? (
        <>
          <Text>{words.recordHint}</Text>
          {status === "retry" && pendingAmount !== null ? (
            <>
              <Text>{fullPrivacy ? m.planning.amountHidden : amountText(pendingAmount, goal.currency)}</Text>
              <Text>{dayLabel(date)}</Text>
            </>
          ) : (
            <>
              <TextField label={words.amountLabel(goal.currency)} value={amount} onChangeText={setAmount}
                keyboardType={amountKeyboard(goal.currency)} editable={status === "idle"} secureTextEntry={fullPrivacy}
                help={fullPrivacy ? undefined : amountReading(amount, goal.currency)} />
              <TextField label={words.contributionDate} value={date} onChangeText={setDate}
                keyboardType="numbers-and-punctuation" editable={status === "idle"} maxLength={10} />
            </>
          )}
          <Button label={status === "retry" ? words.retrySave : words.record} loading={status === "saving"} onPress={save} />
          {status === "idle" ? <Button label={m.common.cancel} variant="ghost" onPress={() => { setEditing(false); setMessage(null); setAmount(""); }} /> : null}
        </>
      ) : canContribute && storage === "available" ? (
        <Button label={words.add} variant="secondary" onPress={() => { setEditing(true); setDate(today()); setMessage(null); }} />
      ) : null}
      {message ? <Text accessibilityLiveRegion="polite">{message}</Text> : null}
      <Button label={historyOpen ? words.hideHistory : words.history} variant="ghost" onPress={() => setHistoryOpen(!historyOpen)} />
      {historyOpen && history.error ? (
        <>
          <Text>{words.historyFailed}</Text>
          <Button label={words.retryHistory} variant="secondary" onPress={history.refresh} />
        </>
      ) : null}
      {historyOpen && !history.data && !history.error ? <Text>{words.historyLoading}</Text> : null}
      {historyOpen && history.data ? (
        <>
          <Text variant="label">{history.data.length ? words.latest : words.none}</Text>
          {history.data.map((entry) => {
            let amountLabel = m.planning.amountUnavailable;
            try { amountLabel = amountText(entry.amount_minor, goal.currency); } catch { /* Unsafe amounts stay unavailable. */ }
            return (
              <View key={entry.id}>
                <Text>{fullPrivacy ? m.planning.amountHidden : amountLabel}</Text>
                <Text variant="caption">{dayLabel(entry.contribution_date)} · {entry.source === "manual" ? words.manual : words.linked}</Text>
                {goal.status !== "archived" && (canManage || entry.created_by === userId) ? (
                  <RemoveContributionControl scope={{ workspaceId, userId }} goalId={goal.id}
                    entryId={entry.id} dateLabel={dayLabel(entry.contribution_date)}
                    onRefresh={() => { history.refresh(); onSaved(); }} />
                ) : null}
              </View>
            );
          })}
        </>
      ) : null}
    </View>
  );
}
