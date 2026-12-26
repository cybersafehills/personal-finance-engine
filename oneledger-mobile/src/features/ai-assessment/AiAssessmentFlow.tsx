import { ActionProblem, SeePlans, type Problem } from "@/features/plan/ActionProblem";
import * as Crypto from "expo-crypto";
import { useCallback, useRef, useState } from "react";
import { View } from "react-native";

import { createAiAssessment, fetchAiAssessments, fetchCreditQuote } from "@/api/mobile-api";
import { Button, Card, EmptyState, Text } from "@/components/ds";
import { tokenAfter } from "@/features/credits/attempt";
import { useQuery } from "@/hooks/useQuery";
import { useMessages } from "@/i18n";

import { assessmentPeriodLabel, type Assessment } from "./parse";

// An AI-written look at the last 30 days of this Space's recorded transactions. Mirrors the web's
// AiAssessmentFlow: disclaimer first, the cost, Confirm (disabled unless the quote can be paid),
// then the assessment and the past ones. One client token per attempt (features/credits/attempt.ts);
// the parent keys this by Space. Household Spaces are refused by the server with a message.

const newToken = () => Crypto.randomUUID();

export function AiAssessmentFlow() {
  const loadQuote = useCallback(() => fetchCreditQuote("ai_assessment"), []);
  const loadList = useCallback(() => fetchAiAssessments(), []);
  const quote = useQuery(loadQuote);
  const list = useQuery(loadList);
  const p = useMessages().paid;
  const w = p.ai;

  const [token, setToken] = useState(newToken);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Problem | null>(null);
  const [latest, setLatest] = useState<Assessment | null>(null);
  const running = useRef(false);

  const payable = quote.data?.ok === true && quote.data.payable;
  // Not enough credits left: a bigger plan is a way on.
  const short = quote.data?.ok === true && quote.data.quote?.enabled === true && quote.data.quote.funding === "insufficient";
  const quoteLine = quote.data ? (quote.data.ok ? quote.data.description : quote.data.message) : quote.error ?? p.common.checkingPrice;
  const disclaimer = w.disclaimer;

  async function confirm() {
    if (running.current || !payable) return;
    running.current = true;
    setBusy(true);
    setError(null);
    setLatest(null);
    try {
      const result = await createAiAssessment(token);
      setToken(tokenAfter(result, token, newToken));
      if (result.ok) setLatest(result.value.assessment);
      else setError(result);
    } finally {
      running.current = false;
      setBusy(false);
      quote.refresh();
      list.refresh();
    }
  }

  const past = (list.data?.ok ? list.data.assessments : []).filter((a) => a.id !== latest?.id);

  return (
    <>
      <Card style={{ gap: 12, padding: 16 }}>
        <Text variant="bodyStrong">{w.last30}</Text>
        <Text variant="caption" color="textMuted" testID="ai-assessment-disclaimer">{disclaimer}</Text>
        <Text variant="label" testID="ai-assessment-quote">{quoteLine}</Text>
        {short && !error ? <SeePlans fullWidth /> : null}
        <Button
          label={busy ? w.assessing : w.assess}
          fullWidth
          loading={busy}
          disabled={busy || !payable}
          onPress={confirm}
        />
        <ActionProblem problem={error} />
      </Card>

      {latest ? <AssessmentCard assessment={latest} fresh /> : null}

      <Text variant="bodyStrong">{w.yours}</Text>
      {list.loading && !list.data ? (
        <Text variant="caption" color="textMuted">{p.common.loading}</Text>
      ) : list.data && !list.data.ok ? (
        <EmptyState
          title={list.data.message}
          action={list.data.reason === "unavailable" ? undefined : <Button label={p.common.tryAgain} variant="secondary" onPress={list.refresh} />}
        />
      ) : list.error && !list.data ? (
        <EmptyState title={list.error} action={<Button label={p.common.tryAgain} variant="secondary" onPress={list.refresh} />} />
      ) : past.length === 0 && !latest ? (
        <EmptyState title={w.none} description={w.noneHelp} />
      ) : (
        past.map((a) => <AssessmentCard key={a.id} assessment={a} />)
      )}
    </>
  );
}

function AssessmentCard({ assessment: a, fresh = false }: { assessment: Assessment; fresh?: boolean }) {
  const w = useMessages().paid.ai;
  return (
    <Card style={{ gap: 8, padding: fresh ? 16 : 14 }}>
      <Text variant="caption" color="textMuted">{assessmentPeriodLabel(a)}</Text>
      <Text variant={fresh ? "heading" : "bodyStrong"}>{a.headline}</Text>
      <View style={{ gap: 6 }}>
        {a.observations.map((o, i) => (
          <Text key={i} variant="body">
            {"\u2022 "}
            {o}
          </Text>
        ))}
      </View>
      <Text variant="caption" color="textMuted">{w.short}</Text>
    </Card>
  );
}
