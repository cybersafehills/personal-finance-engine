import { CreditNotice } from "@/features/plan/CreditNotice";
import * as Linking from "expo-linking";
import {router} from "expo-router";
import { useCallback, useState } from "react";
import { View } from "react-native";

import { fetchStatementDownload, fetchStatements } from "@/api/mobile-api";
import { Badge, Button, Card, EmptyState, Screen, Text } from "@/components/ds";
import type { DownloadFormat, Statement } from "@/features/statements/types";
import { GuideAnchor } from "@/features/guides/GuideAnchor";
import { GuideSuggestion } from "@/features/guides/GuideSuggestion";
import {usePrivacy} from "@/features/privacy/PrivacyProvider";
import { useQuery } from "@/hooks/useQuery";
import {DocumentsHeader,DocumentHero} from "@/features/documents/DocumentUI";
import { formatMoney } from "@/lib/money";
import { space } from "@/theme/tokens";
import { useMessages } from "@/i18n/messages";
import { bearerText, knownText, serverDates } from "@/features/bills/server-words";

const formatStatementMoney = (minor: number | null, currency: Statement["totals"][number]["currency"]) =>
  minor === null ? "—" : formatMoney(BigInt(Math.round(minor)), currency);

// Your generated statements. Totals are the stored figures from the statement
// itself (the app does no statement maths). Creation uses the canonical server
// generator. Downloads ask the server for a fresh five-minute link.
export default function Statements() {
  const m = useMessages();
  const words = m.planning.statements;
  const load = useCallback(() => fetchStatements(), []);
  const { data, loading, refresh } = useQuery(load,{refreshIntervalMs:15000});

  return (
    <Screen>
      <DocumentsHeader tab="statements" />
      <GuideSuggestion id="statements" enabled={data?.ok === true && data.enabled} />
      <CreditNotice kind="statements" />
      {data?.ok&&data.enabled ? <GuideAnchor id="page-statements"><DocumentHero title={words.createTitle} detail={words.createDetail} action={words.createAction} onPress={()=>router.push('/statement-create')}/></GuideAnchor> : null}
      <Text variant="bodyStrong">{words.yours}</Text>

      {loading && !data ? (
        <Text variant="caption" color="textMuted">
          {m.common.loading}
        </Text>
      ) : data && !data.ok ? (
        <EmptyState
          title={bearerText(data.message, "statements")}
          action={
            data.reason === "unavailable" ? undefined : (
              <Button label={m.common.tryAgain} variant="secondary" onPress={refresh} />
            )
          }
        />
      ) : data && !data.enabled ? (
        <EmptyState title={words.unavailableYet} />
      ) : data && data.statements.length === 0 ? (
        <EmptyState
          variant="setup"
          title={words.emptyTitle}
          description={words.emptyDescription}
          action={<Button label={words.create} onPress={()=>router.push('/statement-create')}/>}
        />
      ) : data ? (
        data.statements.map((s) => <StatementCard key={s.id} statement={s} />)
      ) : null}
      <Text variant="caption" color="textMuted">{words.disclaimerList}</Text>
    </Screen>
  );
}

function StatementCard({ statement: s }: { statement: Statement }) {
  const {amountsHidden}=usePrivacy();
  const words = useMessages().planning.statements;
  const money=(minor:number|null,currency:Statement["totals"][number]["currency"])=>amountsHidden?"••••••":formatStatementMoney(minor,currency);
  const [expanded,setExpanded]=useState(false);
  const [busy, setBusy] = useState<DownloadFormat | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const mixed = s.totals.length > 1;

  async function download(format: DownloadFormat) {
    setBusy(format);
    setMessage(null);
    // Always a fresh link: it lives five minutes and is opened immediately.
    const result = await fetchStatementDownload(s.id, format);
    setBusy(null);
    if (!result.ok) {
      setMessage(bearerText(result.message, "statement"));
      return;
    }
    try {
      await Linking.openURL(result.url);
    } catch {
      setMessage(words.openFailed);
    }
  }

  return (
    <Card style={{ gap: 10,padding:14 }}>
      <View style={{ gap: 2 }}>
        <Text variant="bodyStrong" style={{fontSize:14,lineHeight:20}}>{serverDates(s.periodLabel)}</Text>
        <Text variant="caption" color="textMuted">
          {knownText((p) => p.statements.scopes, s.scopeLabel)} · {knownText((p) => p.statements.types, s.typeLabel)} · {words.transactions(s.transactionCount)}
        </Text>
        <Text variant="caption" color="textMuted">
          {s.reference}
        </Text>
      </View>

      <View style={{ flexDirection: "row", gap: space[2], flexWrap: "wrap" }}>
        {s.status !== "ready" ? (
          <Badge variant={s.status === "failed" ? "attention" : "neutral"}>
            {s.status === "failed" ? words.failed : words.preparing}
          </Badge>
        ) : null}
        {s.isUpdatedVersion ? <Badge variant="neutral">{words.updated}</Badge> : null}
        {s.warningCount > 0 ? (
          <Badge variant="attention">
            {words.coverageNotes(s.warningCount)}
          </Badge>
        ) : null}
      </View>

      {s.status === "ready"&&!expanded ? s.totals.map(t=><View key={t.currency} style={{flexDirection:"row",gap:12}}><View style={{flex:1,gap:3}}><Text variant="caption" color="textMuted">{words.moneyIn}</Text><Text variant="bodyStrong" color="moneyPositive" style={{fontSize:13}}>{money(t.creditsMinor,t.currency)}</Text></View><View style={{flex:1,gap:3}}><Text variant="caption" color="textMuted">{words.moneyOut}</Text><Text variant="bodyStrong" color="danger" style={{fontSize:13}}>{money(t.debitsMinor,t.currency)}</Text></View></View>) : null}
      {s.status === "ready"&&expanded
        ? s.totals.map((t) => (
            <View key={t.currency} style={{ gap: 2 }}>
              {mixed ? (
                <Text variant="label" color="textSecondary">
                  {t.currency}
                </Text>
              ) : null}
              <Text variant="label" color="textSecondary" tabular>
                {words.openingClosing(money(t.openingMinor, t.currency), money(t.closingMinor, t.currency))}
              </Text>
              <Text variant="label" color="textSecondary" tabular>
                {words.inOutFees(money(t.creditsMinor, t.currency), money(t.debitsMinor, t.currency), money(t.feesMinor, t.currency))}
              </Text>
              {t.reconciles === false ? (
                <Text variant="caption" color="attention">
                  {words.mismatch}
                </Text>
              ) : null}
            </View>
          ))
        : null}

      {s.status === "ready" ? <Button label={expanded ? words.hideDetails : words.viewDetails} variant="ghost" size="sm" onPress={()=>setExpanded(!expanded)}/> : null}
      {s.status === "failed" ? <Button label={words.reviewNew} size="sm" variant="secondary" onPress={()=>router.push("/statement-create")}/> : null}
      {s.status === "ready"&&expanded ? (
        <View style={{ flexDirection: "row", gap: space[2] }}>
          <View style={{ flex: 1 }}>
            <Button
              label="PDF"
              variant="secondary"
              fullWidth
              loading={busy === "pdf"}
              disabled={busy !== null}
              onPress={() => download("pdf")}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Button
              label="CSV"
              variant="secondary"
              fullWidth
              loading={busy === "csv"}
              disabled={busy !== null}
              onPress={() => download("csv")}
            />
          </View>
        </View>
      ) : null}
      {message ? (
        <Text variant="label" color="attention" accessibilityLiveRegion="polite">
          {message}
        </Text>
      ) : null}
    </Card>
  );
}
