import * as Crypto from "expo-crypto";
import { useCallback, useRef, useState } from "react";
import { View } from "react-native";

import {
  createLenderSummary,
  fetchCreditQuote,
  fetchLenderSummaries,
  fetchLenderSummaryDocument,
} from "@/api/mobile-api";
import { Button, Card, EmptyState, SegmentedControl, Text } from "@/components/ds";
import { saveBase64File } from "@/features/account/save-export";
import { tokenAfter } from "@/features/credits/attempt";
import { useQuery } from "@/hooks/useQuery";

import { LENDER_MONTHS, lenderPeriodLabel, type LenderMonths, type LenderSummary } from "./parse";

// Pick 3, 6 or 12 months, see the cost, confirm, download the PDF. Mirrors the web's
// LenderSummaryFlow: Confirm stays disabled unless the quote can be paid. One client token per
// attempt (features/credits/attempt.ts): kept only when the last attempt got no answer, new after
// any finished answer, and new when the period changes. The parent keys this by Space, so
// switching Space starts over with a new token.

const OPTIONS = LENDER_MONTHS.map((m) => ({ value: String(m) as `${LenderMonths}`, label: `${m} months` }));
const newToken = () => Crypto.randomUUID();

export function LenderSummaryFlow() {
  const loadQuote = useCallback(() => fetchCreditQuote("specialized_report"), []);
  const loadList = useCallback(() => fetchLenderSummaries(), []);
  const quote = useQuery(loadQuote);
  const list = useQuery(loadList);

  const [months, setMonths] = useState<LenderMonths>(6);
  const [token, setToken] = useState(newToken);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdId, setCreatedId] = useState<string | null>(null);
  const running = useRef(false);

  const payable = quote.data?.ok === true && quote.data.payable;
  const quoteLine = quote.data ? (quote.data.ok ? quote.data.description : quote.data.message) : quote.error ?? "Checking the price…";

  function choose(value: `${LenderMonths}`) {
    const next = Number(value) as LenderMonths;
    if (next === months) return;
    setMonths(next);
    // A different request: never reuse the previous attempt's token for it.
    setToken(newToken());
    setError(null);
  }

  async function confirm() {
    if (running.current || !payable) return;
    running.current = true;
    setBusy(true);
    setError(null);
    setCreatedId(null);
    try {
      const result = await createLenderSummary(months, token);
      setToken(tokenAfter(result, token, newToken));
      if (result.ok) setCreatedId(result.value.id);
      else setError(result.message);
    } finally {
      running.current = false;
      setBusy(false);
      quote.refresh();
      list.refresh();
    }
  }

  const summaries = list.data?.ok ? list.data.summaries : [];
  const createdSummary: LenderSummary | undefined = createdId ? summaries.find((s) => s.id === createdId) : undefined;

  return (
    <>
      <Text variant="caption" color="textMuted">
        A PDF for a loan or rental application: average monthly income, spending and net cash flow, each
        month&apos;s figures, recorded balances and regular income. Transfers between your own wallets are not
        counted.
      </Text>

      <Card style={{ gap: 12, padding: 16 }}>
        <Text variant="bodyStrong">Period</Text>
        <SegmentedControl label="Period" options={OPTIONS} value={String(months) as `${LenderMonths}`} onChange={choose} disabled={busy} />
        <Text variant="caption" color="textMuted">Whole calendar months, ending with the last complete month.</Text>
        <Text variant="label" testID="lender-summary-quote">{quoteLine}</Text>
        <Button
          label={busy ? "Creating…" : "Create lender summary"}
          fullWidth
          loading={busy}
          disabled={busy || !payable}
          onPress={confirm}
        />
        {error ? (
          <Text variant="label" color="attention" accessibilityLiveRegion="polite">
            {error}
          </Text>
        ) : null}
      </Card>

      {createdId ? (
        <Card style={{ gap: 10, padding: 16 }}>
          <Text variant="heading">Your summary is ready</Text>
          {createdSummary ? <Text variant="caption" color="textMuted">{lenderPeriodLabel(createdSummary)}</Text> : null}
          <DownloadButton id={createdId} label="Download PDF" variant="primary" />
        </Card>
      ) : null}

      <Text variant="bodyStrong">Your lender summaries</Text>
      {list.loading && !list.data ? (
        <Text variant="caption" color="textMuted">Loading…</Text>
      ) : list.data && !list.data.ok ? (
        <EmptyState
          title={list.data.message}
          action={list.data.reason === "unavailable" ? undefined : <Button label="Try again" variant="secondary" onPress={list.refresh} />}
        />
      ) : list.error && !list.data ? (
        <EmptyState title={list.error} action={<Button label="Try again" variant="secondary" onPress={list.refresh} />} />
      ) : summaries.length === 0 ? (
        <EmptyState title="No lender summaries yet" description="Create one above. Downloading it again later is free." />
      ) : (
        summaries.map((s) => (
          <Card key={s.id} style={{ gap: 8, padding: 14 }}>
            <Text variant="bodyStrong" style={{ fontSize: 14, lineHeight: 20 }}>{lenderPeriodLabel(s)}</Text>
            <Text variant="caption" color="textMuted">Created {s.createdAt.slice(0, 10)}</Text>
            <DownloadButton id={s.id} label="Download PDF" variant="secondary" />
          </Card>
        ))
      )}

      <Text variant="caption" color="textMuted">
        Built from the transactions recorded in OneLedger. It is not a bank statement.
      </Text>
    </>
  );
}

function DownloadButton({ id, label, variant }: { id: string; label: string; variant: "primary" | "secondary" }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; problem: boolean } | null>(null);

  async function download() {
    setBusy(true);
    setMessage(null);
    try {
      const doc = await fetchLenderSummaryDocument(id);
      if (!doc.ok) {
        setMessage({ text: doc.message, problem: true });
        return;
      }
      const saved = await saveBase64File(doc.filename, doc.base64, "application/pdf");
      setMessage(saved ? { text: "The PDF was saved or shared.", problem: false } : null);
    } catch {
      setMessage({ text: "Couldn't save the PDF. Try again.", problem: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: 6 }}>
      <Button label={label} variant={variant} size="sm" loading={busy} disabled={busy} onPress={download} />
      {message ? (
        <Text variant="label" color={message.problem ? "attention" : "textSecondary"} accessibilityLiveRegion="polite">
          {message.text}
        </Text>
      ) : null}
    </View>
  );
}
