import { useRef, useState } from "react";
import { View } from "react-native";

import { Button, Card, SelectField, Text } from "@/components/ds";
import { useMessages } from "@/i18n/messages";
import { formatFullDateTime } from "@/lib/kigali-time";
import { space } from "@/theme/tokens";

import {
  restoreTransaction,
  VOID_REASONS,
  voidReasonLabel,
  voidTransaction,
  type VoidReason,
  type VoidState,
} from "./void";

// "Remove this entry" on a transaction, its confirm step, and the Voided state
// with a way back. The transaction is never deleted; it only stops counting.
export function VoidCard({
  transactionId,
  state,
  onChanged,
  onCorrect,
}: {
  transactionId: string;
  state: VoidState | null;
  /** After a successful remove or put back: reload and sync. */
  onChanged: () => void;
  onCorrect: () => void;
}) {
  const msg = useMessages();
  const t = msg.activity.voiding;
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState<VoidReason>("wrong_details");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);

  async function run(work: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      await work();
      setAsking(false);
      onChanged();
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : t.failed);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  if (!state) return null;
  const { voided, canChange } = state;
  const problem = error ? (
    <Text variant="label" color="attention" accessibilityRole="alert">
      {error}
    </Text>
  ) : null;

  if (voided) {
    const who = voided.by === "you" ? t.byYou : voided.by ? t.byName(voided.by.name) : t.bySomeone;
    return (
      <Card style={{ gap: space[3] }}>
        <View style={{ gap: space[1] }}>
          <Text variant="bodyStrong" accessibilityRole="header">
            {t.voided}
          </Text>
          <Text variant="label" color="textSecondary">
            {t.voidedDetail}
          </Text>
          <Text variant="label" color="textMuted">
            {`${voidReasonLabel(voided.reason)} · ${who} · ${formatFullDateTime(voided.at)}`}
          </Text>
        </View>
        {canChange ? (
          <>
            <Button label={t.addCorrected} fullWidth disabled={busy} onPress={onCorrect} />
            <Button
              label={t.putBack}
              variant="secondary"
              fullWidth
              loading={busy}
              onPress={() => void run(() => restoreTransaction(transactionId))}
            />
          </>
        ) : null}
        {problem}
      </Card>
    );
  }

  if (!canChange) return null;
  if (!asking) return <Button label={t.remove} variant="ghost" fullWidth onPress={() => setAsking(true)} />;
  return (
    <Card style={{ gap: space[3] }}>
      <View style={{ gap: space[1] }}>
        <Text variant="bodyStrong" accessibilityRole="header">
          {t.confirmTitle}
        </Text>
        <Text variant="label" color="textSecondary">
          {t.confirmDetail}
        </Text>
      </View>
      <SelectField
        label={t.why}
        value={reason}
        onChange={(value) => value && setReason(value as VoidReason)}
        options={VOID_REASONS.map((value) => ({ value, label: t.reasons[value] }))}
        searchable={false}
        disabled={busy}
      />
      <Button
        label={t.confirm}
        variant="destructive"
        fullWidth
        loading={busy}
        onPress={() => void run(() => voidTransaction(transactionId, reason))}
      />
      <Button label={t.keep} variant="ghost" fullWidth disabled={busy} onPress={() => setAsking(false)} />
      {problem}
    </Card>
  );
}
