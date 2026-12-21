import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { View } from "react-native";

import { Badge, Button, Card, EmptyState, Screen, ScreenHeader, Text, TextField } from "@/components/ds";
import { cancelRequest, getRequest, linkRequestPayment, markRequestPaid, type ChangeResult } from "@/features/requests/actions";
import { destinationText, requestAmountText, statusBadge } from "@/features/requests/input";
import { useQuery } from "@/hooks/useQuery";
import { formatDateTime } from "@/lib/kigali-time";
import { formatMoney } from "@/lib/money";
import { space } from "@/theme/tokens";
import { useMessages } from "@/i18n/messages";

// One payment request. The link isn't shown here (it was shown once, when you
// created the request). From here you can confirm you were paid - by linking
// the real incoming payment, or by marking it paid yourself - or cancel it.

export default function RequestDetail() {
  const m = useMessages().pay;
  const { id } = useLocalSearchParams<{ id: string }>();
  const load = useCallback(() => getRequest(id), [id]);
  const { data, loading, refresh } = useQuery(load);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [confirm, setConfirm] = useState<null | "cancel" | "paid">(null);

  async function run(fn: () => Promise<ChangeResult>) {
    setBusy(true);
    setError(null);
    const res = await fn();
    setBusy(false);
    setConfirm(null);
    if (res.ok) refresh();
    else setError(res.message);
  }

  return (
    <Screen>
      {loading && !data ? (
        <Text variant="label" color="textMuted">
          {m.common.loading}
        </Text>
      ) : data && !data.ok ? (
        <EmptyState title={data.message} action={<Button label={m.common.tryAgain} variant="secondary" onPress={refresh} />} />
      ) : data && data.ok ? (
        (() => {
          const r = data.request;
          const b = statusBadge(r.status);
          const canCancel = r.status === "open" || r.status === "expired";
          const canMark = r.status === "open";
          const canLink = r.status === "open" || r.status === "expired";
          return (
            <>
              <ScreenHeader title={requestAmountText(r.amountMinor, r.currency)} subtitle={r.recipientDisplay} />
              <Badge variant={b.variant}>{b.label}</Badge>

              {r.status === "marked_paid_by_owner" ? (
                <Text variant="label" color="attention">
                  {m.requests.markedByYou}
                </Text>
              ) : null}

              <Card style={{ gap: space[2] }}>
                <Row label={r.destinationType === "momo_phone" ? m.common.mobileNumber : m.common.merchantCode} value={destinationText(r)} />
                {r.description ? <Row label={m.requests.description} value={r.description} /> : null}
                {r.reference ? <Row label={m.requests.reference} value={r.reference} /> : null}
                <Row label={m.requests.validUntil} value={formatDateTime(r.expiresAt)} />
                <Row label={m.requests.createdLabel} value={formatDateTime(r.createdAt)} />
              </Card>

              <Text variant="caption" color="textMuted">
                {m.requests.linkOnce}
              </Text>

              {error ? (
                <Text variant="label" color="attention" accessibilityRole="alert">
                  {error}
                </Text>
              ) : null}

              {r.matchedTransactionId ? <Button label={m.requests.viewLinked} variant="secondary" onPress={() => router.push({ pathname: "/transaction/[id]", params: { id: r.matchedTransactionId! } })} /> : null}

              {canLink ? (
                <View style={{ gap: space[2] }}>
                  <Text variant="bodyStrong">{m.requests.linkTitle}</Text>
                  {data.candidates.length === 0 ? (
                    <Text variant="label" color="textSecondary">
                      {r.amountMinor === null ? m.requests.noneOpenAmount : m.requests.noneExact}
                    </Text>
                  ) : (
                    data.candidates.map((c) => (
                      <Card key={c.id} style={{ gap: space[2] }}>
                        <Text variant="label">
                          {c.counterpartyName ?? m.requests.unknownSender} · {formatDateTime(c.occurredAt)}{c.amountMinor !== undefined ? ` · ${formatMoney(c.amountMinor, "RWF")}` : ""}
                        </Text>
                        <Button label={m.requests.thisIsIt} variant="secondary" disabled={busy} onPress={() => run(() => linkRequestPayment(r.id, c.id))} />
                      </Card>
                    ))
                  )}
                </View>
              ) : null}

              {canMark ? (
                <View style={{ gap: space[2] }}>
                  <Text variant="bodyStrong">{m.requests.markTitle}</Text>
                  <Text variant="caption" color="textMuted">
                    {m.requests.markBody}
                  </Text>
                  <TextField label={m.requests.note} value={note} onChangeText={setNote} maxLength={200} />
                  {confirm === "paid" ? (
                    <View style={{ gap: space[2] }}>
                      <Button label={m.requests.yesMarkPaid} disabled={busy} onPress={() => run(() => markRequestPaid(r.id, note))} fullWidth />
                      <Button label={m.requests.keepOpen} variant="ghost" onPress={() => setConfirm(null)} />
                    </View>
                  ) : (
                    <Button label={m.requests.markPaid} variant="secondary" onPress={() => setConfirm("paid")} />
                  )}
                </View>
              ) : null}

              {canCancel ? (
                <View style={{ gap: space[2] }}>
                  <Text variant="bodyStrong">{m.requests.cancelTitle}</Text>
                  <Text variant="caption" color="textMuted">
                    {m.requests.cancelBody}
                  </Text>
                  {confirm === "cancel" ? (
                    <View style={{ gap: space[2] }}>
                      <Button label={m.requests.yesCancel} disabled={busy} onPress={() => run(() => cancelRequest(r.id))} fullWidth />
                      <Button label={m.requests.keepOpen} variant="ghost" onPress={() => setConfirm(null)} />
                    </View>
                  ) : (
                    <Button label={m.requests.cancel} variant="secondary" onPress={() => setConfirm("cancel")} />
                  )}
                </View>
              ) : null}
            </>
          );
        })()
      ) : null}
    </Screen>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: space[3] }}>
      <Text variant="label" color="textMuted">
        {label}
      </Text>
      <Text variant="label" style={{ flexShrink: 1, textAlign: "right" }}>
        {value}
      </Text>
    </View>
  );
}
