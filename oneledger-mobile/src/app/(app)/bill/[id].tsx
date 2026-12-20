import * as Linking from "expo-linking";
import { useLocalSearchParams } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { View } from "react-native";

import { fetchBill, fetchBillOriginal } from "@/api/mobile-api";
import { Badge, Button, Card, EmptyState, Screen, ScreenHeader, Text } from "@/components/ds";
import type { BillDetail } from "@/features/bills/types";
import { useQuery } from "@/hooks/useQuery";
import { config } from "@/lib/config";
import { space } from "@/theme/tokens";
import { useMessages } from "@/i18n/messages";
import { bearerText, serverDates } from "@/features/bills/server-words";
import { actorText, eventText, fieldLabel, fieldValue, severityText, sizeText, statusText, typeText } from "@/features/bills/words";

// One invoice or receipt. Read-only: fields, checks and history are rendered by
// the server; the original file and every edit stay on the web. Extracted values
// are the document's claims, not verified data.
export default function BillScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const load = useCallback(() => fetchBill(id), [id]);
  const { data, loading, refresh } = useQuery(load);
  const m = useMessages();

  if (!data || !data.ok) {
    return (
      <Screen>
        {loading && !data ? (
          <Text variant="label" color="textMuted">
            {m.common.loading}
          </Text>
        ) : (
          <EmptyState
            title={data && !data.ok ? bearerText(data.message, "document") : m.planning.bills.notFound}
            action={
              data && !data.ok && (data.reason === "not_found" || data.reason === "unavailable") ? undefined : (
                <Button label={m.common.tryAgain} variant="secondary" onPress={refresh} />
              )
            }
          />
        )}
      </Screen>
    );
  }
  return <BillBody bill={data.bill} />;
}

function BillBody({ bill }: { bill: BillDetail }) {
  const m = useMessages();
  const words = m.planning.bills;
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  // A ref, not state: several taps in one instant all see the old state, and each
  // ask is audited on the server, so a double tap must be one request.
  const inFlight = useRef(false);

  async function openOriginal() {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setMessage(null);
    try {
      // Always a fresh link, opened at once; never stored or logged.
      const result = await fetchBillOriginal(bill.id);
      if (!result.ok) {
        setMessage(bearerText(result.message, "document"));
        return;
      }
      try {
        await Linking.openURL(result.url);
      } catch {
        setMessage(words.openFailed);
      }
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <Screen>
      <ScreenHeader title={bill.filename} subtitle={words.claims} />
      <Button label={words.reviewOnWeb} variant="secondary" onPress={() => void Linking.openURL(`${config.apiBaseUrl}/bills/${encodeURIComponent(bill.id)}`).catch(() => setMessage(words.webFailed))} />
      <View style={{ flexDirection: "row" }}>
        <Badge variant={bill.tone}>{statusText(bill.status, bill.statusLabel)}</Badge>
      </View>

      <Card style={{ gap: space[1] }}>
        <Text variant="bodyStrong">{words.document}</Text>
        <Text variant="label" color="textSecondary">
          {`${typeText(bill.typeLabel)} · ${sizeText(bill.sizeLabel)}${bill.pageCount ? ` · ${words.pages(bill.pageCount)}` : ""}`}
        </Text>
        <Text variant="caption" color="textMuted">{words.uploaded(serverDates(bill.uploadedLabel))}</Text>
        {bill.canViewOriginal ? (
          <Button label={words.viewOriginal} variant="secondary" fullWidth loading={busy} onPress={openOriginal} />
        ) : (
          <Text variant="caption" color="textMuted">
            {words.noOriginalPermission}
          </Text>
        )}
        {message ? (
          <Text variant="label" color="attention" accessibilityRole="alert">
            {message}
          </Text>
        ) : null}
      </Card>

      {bill.extraction === null ? (
        <Card>
          <Text variant="label" color="textSecondary">
            {words.extractionOff}
          </Text>
        </Card>
      ) : (
        <>
          <Card style={{ gap: space[2] }}>
            <Text variant="bodyStrong">{words.fields}</Text>
            {bill.extraction.fields.length === 0 ? (
              <Text variant="label" color="textMuted">{words.nothingExtracted}</Text>
            ) : (
              bill.extraction.fields.map((f, i) => (
                <View key={`${f.key}-${i}`} accessible accessibilityLabel={m.planning.labelled(fieldLabel(f), fieldValue(f.value))}>
                  <Text variant="caption" color="textMuted">{fieldLabel(f)}</Text>
                  <Text variant="body">{fieldValue(f.value)}</Text>
                </View>
              ))
            )}
          </Card>

          {bill.extraction.lineItems.length > 0 ? (
            <Card style={{ gap: space[2] }}>
              <Text variant="bodyStrong">{words.lineItems}</Text>
              {bill.extraction.lineItems.map((li, i) => (
                <View
                  key={i}
                  accessible
                  accessibilityLabel={words.lineItemLabel(li.description, li.quantityLabel, fieldValue(li.totalLabel))}
                  style={{ flexDirection: "row", justifyContent: "space-between", gap: space[2] }}
                >
                  <Text variant="body" style={{ flexShrink: 1 }}>
                    {li.quantityLabel ? `${li.quantityLabel} × ${li.description}` : li.description}
                  </Text>
                  <Text variant="bodyStrong">{fieldValue(li.totalLabel)}</Text>
                </View>
              ))}
            </Card>
          ) : null}
        </>
      )}

      {bill.checks ? (
        <Card style={{ gap: space[2] }}>
          <Text variant="bodyStrong">{words.checks}</Text>
          {bill.checks.outOfDate ? (
            <Text variant="label" color="attention">
              {words.outOfDate}
            </Text>
          ) : null}
          {bill.checks.findings.length === 0 ? (
            <Text variant="label" color="textMuted">{words.noIssues}</Text>
          ) : (
            bill.checks.findings.map((f) => (
              <View key={f.id} accessible accessibilityLabel={m.planning.labelled(severityText(f.severity, f.severityLabel), `${f.title}. ${f.detail}`)} style={{ gap: space[1] }}>
                <Badge variant={f.severity === "blocking" ? "attention" : "neutral"}>{severityText(f.severity, f.severityLabel)}</Badge>
                <Text variant="bodyStrong">{f.title}</Text>
                <Text variant="label" color="textSecondary">{f.detail}</Text>
                {f.suggestedAction ? <Text variant="caption" color="textMuted">{f.suggestedAction}</Text> : null}
              </View>
            ))
          )}
        </Card>
      ) : null}

      <Card style={{ gap: space[2] }}>
        <Text variant="bodyStrong">{words.history}</Text>
        {bill.history === null ? (
          <Text variant="label" color="textMuted">
            {words.noHistoryPermission}
          </Text>
        ) : bill.history.length === 0 ? (
          <Text variant="label" color="textMuted">{words.noHistory}</Text>
        ) : (
          bill.history.map((e) => (
            <View key={e.id} accessible accessibilityLabel={`${eventText(e.label)}. ${actorText(e.byLabel)}, ${serverDates(e.whenLabel)}`}>
              <Text variant="body">{eventText(e.label)}</Text>
              <Text variant="caption" color="textMuted">{`${actorText(e.byLabel)} · ${serverDates(e.whenLabel)}`}</Text>
            </View>
          ))
        )}
      </Card>
    </Screen>
  );
}
