import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useRef, useState } from "react";

import { Button, Card, EmptyState, Screen, SegmentedControl, SelectField, SkeletonRows, Text, TextField } from "@/components/ds";
import { listManualAccounts, type ManualEntryIds } from "@/features/manual/actions";
import { buildManualTransaction, type ManualAccount } from "@/features/manual/input";
import { CheckClosedError, dismissMessageCheck, listMessageChecks, recordMessageCheck, type MessageCheck } from "@/features/message-checks/api";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { useQuery } from "@/hooks/useQuery";
import { useMessages } from "@/i18n/messages";
import { amountKeyboard, amountReading } from "@/lib/amount-input";
import { formatDateTime } from "@/lib/kigali-time";
import { useOffline } from "@/offline/offline-context";
import { space } from "@/theme/tokens";

const done = () => (router.canGoBack() ? router.back() : router.replace("/"));

/** Opened from a red row on Home: what the message said, and what really happened. */
export default function CheckMessage() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { activeId } = useActiveSpace();
  const msg = useMessages();
  const t = msg.activity.check;
  const load = useCallback(async () => {
    const [checks, accounts] = await Promise.all([listMessageChecks(activeId), listManualAccounts()]);
    return { check: checks.find((c) => c.id === id) ?? null, accounts: accounts.filter((a) => a.currency === "RWF") };
  }, [activeId, id]);
  const { data, loading, error, refresh } = useQuery(load);

  // Keeps the form in place when a later read finds it already closed.
  if (data?.check && data.accounts.length) return <Answer key={data.check.id} check={data.check} accounts={data.accounts} />;
  return (
    <Screen>
      {loading ? <SkeletonRows count={4} label={msg.common.loading} />
        : error ? <EmptyState title={t.loadFailed} action={<Button label={msg.common.tryAgain} variant="secondary" onPress={refresh} />} />
          : <EmptyState title={t.closedTitle} description={t.closedDetail} action={<Button label={t.close} variant="secondary" onPress={done} />} />}
    </Screen>
  );
}

function Answer({ check, accounts }: { check: MessageCheck; accounts: ManualAccount[] }) {
  const msg = useMessages();
  const t = msg.activity.check;
  const m = msg.activity.manual;
  const offline = useOffline();
  const [direction, setDirection] = useState<"in" | "out" | null>(check.direction);
  const [amountText, setAmountText] = useState(check.amount === null ? "" : String(check.amount));
  const [feeText, setFeeText] = useState("");
  const [counterparty, setCounterparty] = useState(check.counterparty ?? "");
  // For "which wallet?" nothing is chosen for them.
  const [accountId, setAccountId] = useState<string | null>(check.reason === "which_wallet" ? null : check.accountId);
  const [busy, setBusy] = useState<"yes" | "not_completed" | "not_transaction" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const inFlight = useRef(false);
  // The same answer sent twice is one entry.
  const [ids] = useState<ManualEntryIds>(() => ({ opId: offline.newId(), transactionId: offline.newId() }));

  async function answer(kind: "yes" | "not_completed" | "not_transaction", send: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(kind);
    setProblem(null);
    try {
      await send();
      // The entry was made on the server: bring it to this phone's lists.
      if (kind === "yes") void offline.syncAfterChange();
      done();
    } catch (e) {
      inFlight.current = false;
      setBusy(null);
      setProblem(e instanceof CheckClosedError ? t.closedDetail : m.saveFailed);
    }
  }

  function record() {
    const account = accounts.find((a) => a.id === accountId);
    if (!direction) return setProblem(t.chooseDirection);
    if (!account) return setProblem(t.chooseWallet);
    const built = buildManualTransaction(
      { transactionType: "other", direction, amountText, feeText: direction === "out" ? feeText : "", when: { kind: "now" }, counterpartyName: counterparty, notes: "" },
      account,
      Date.now(),
    );
    if (!built.ok) return setProblem(built.error);
    void answer("yes", () => recordMessageCheck(check.id, built.args, ids));
  }

  return (
    <Screen>
      <Text variant="title">{t.question}</Text>
      <Text color="textSecondary">{t.reasons[check.reason]}</Text>
      <Card style={{ gap: space[2] }}>
        <Text variant="caption" color="textMuted">{t.messageFrom(formatDateTime(check.occurredAt))}</Text>
        <Text selectable>{check.message}</Text>
      </Card>
      <Text variant="label" color="attention">{direction === "in" ? t.checkBalanceIn : t.checkBalance}</Text>

      <Card style={{ gap: space[3] }}>
        <SegmentedControl
          label={m.direction}
          value={direction as "in" | "out"}
          onChange={setDirection}
          options={[{ value: "out", label: m.moneyOut }, { value: "in", label: m.moneyIn }]}
        />
        <TextField label={m.amount("RWF")} value={amountText} onChangeText={setAmountText} keyboardType={amountKeyboard("RWF")} placeholder="0" help={amountReading(amountText, "RWF")} />
        {direction === "out" ? <TextField label={m.fee} value={feeText} onChangeText={setFeeText} keyboardType={amountKeyboard("RWF")} placeholder="0" help={amountReading(feeText, "RWF")} /> : null}
        <TextField label={direction === "in" ? m.fromWhom : m.whoOrWhat} value={counterparty} onChangeText={setCounterparty} autoCapitalize="words" />
        {accounts.length > 1 || !accountId ? (
          <SelectField label={m.account} value={accountId} onChange={setAccountId} options={accounts.map((a) => ({ value: a.id, label: a.name }))} />
        ) : null}
      </Card>

      {problem ? <Text variant="label" color="attention" accessibilityRole="alert">{problem}</Text> : null}
      <Button label={t.yes} fullWidth loading={busy === "yes"} disabled={busy !== null && busy !== "yes"} onPress={record} />
      <Button label={t.notCompleted} variant="secondary" fullWidth loading={busy === "not_completed"} disabled={busy !== null && busy !== "not_completed"} onPress={() => void answer("not_completed", () => dismissMessageCheck(check.id, "not_completed"))} />
      <Button label={t.notTransaction} variant="secondary" fullWidth loading={busy === "not_transaction"} disabled={busy !== null && busy !== "not_transaction"} onPress={() => void answer("not_transaction", () => dismissMessageCheck(check.id, "not_transaction"))} />
      <Button label={t.later} variant="ghost" fullWidth disabled={busy !== null} onPress={done} />
    </Screen>
  );
}
