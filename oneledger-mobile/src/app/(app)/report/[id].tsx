import { lookup, useMessages } from "@/i18n/messages";
import * as Linking from "expo-linking";
import { useLocalSearchParams } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { View } from "react-native";

import { fetchReport, fetchReportDownload } from "@/api/mobile-api";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ProgressBar,
  Screen,
  ScreenHeader,
  StatTile,
  Text } from "@/components/ds";
import { barFraction, statusDisplay } from "@/features/budgets/display";
import { countLabel, inRows, shareFraction, signedPercent, toneColor, toneWord } from "@/features/reports/display";
import type { Report } from "@/features/reports/types";
import { useQuery } from "@/hooks/useQuery";
import { formatRwf, formatSignedRwf, localizeAmount } from "@/lib/money";
import { space } from "@/theme/tokens";

const money = (minor: number) => formatRwf(Math.round(minor));

/** The server sends a trend's figure as English text: "RWF 1,200" or a bare count. */
function trendValue(label: string): string {
  const amount = /^RWF\s([\d,]+)$/.exec(label);
  if (amount) return formatRwf(Number(amount[1].replace(/,/g, "")));
  return /^[\d,.]+$/.test(label) ? localizeAmount(label) : label;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card style={{ gap: space[3] }}>
      <Text variant="caption" color="textMuted" accessibilityRole="header">
        {title.toUpperCase()}
      </Text>
      {children}
    </Card>
  );
}

// One daily report. Every figure is from its stored snapshot and every sentence
// and date is rendered by the server with the web's own functions; this only
// displays them. The PDF is a fresh five-minute link asked for on each tap.
export default function ReportDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const load = useCallback(() => fetchReport(id), [id]);
  const { data, loading, refresh } = useQuery(load);
  const msg = useMessages();


  if (!data || !data.ok) {
    return (
      <Screen>
        {loading && !data ? (
          <Text variant="label" color="textMuted">
            {msg.common.loading}
          </Text>
        ) : (
          <EmptyState
            title={data && !data.ok ? data.message : msg.activity.reports.notFound}
            action={
              data && !data.ok && (data.reason === "not_found" || data.reason === "unavailable") ? undefined : (
                <Button label={msg.common.tryAgain} variant="secondary" onPress={refresh} />
              )
            }
          />
        )}
      </Screen>
    );
  }

  return <ReportBody report={data.report} />;
}

function ReportBody({ report }: { report: Report }) {
  const msg = useMessages();
  const t = msg.activity.reports;
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  // A ref, not the state above: several taps in the same instant all see the
  // old state, so only a ref reliably makes a double tap one request.
  const inFlight = useRef(false);
  const s = report.snapshot;

  async function openPdf() {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setMessage(null);
    // Always a fresh link: it lives five minutes and is opened immediately.
    const result = await fetchReportDownload(report.id);
    if (!result.ok) {
      inFlight.current = false;
      setBusy(false);
      setMessage(result.message);
      return;
    }
    try {
      await Linking.openURL(result.url);
    } catch {
      setMessage(t.openPdfFailed);
    }
    inFlight.current = false;
    setBusy(false);
  }

  const tiles = s
    ? [
        { label: t.received, value: money(s.moneyReceivedRwf) },
        { label: t.spent, value: money(s.moneySpentRwf) },
        { label: t.fees, value: money(s.feesRwf) },
        { label: t.transactions, value: `${s.transactionCount}` },
        ...(s.largestOutflowRwf !== null ? [{ label: t.largestOut, value: money(s.largestOutflowRwf) }] : []),
        ...(s.largestInflowRwf !== null ? [{ label: t.largestIn, value: money(s.largestInflowRwf) }] : []),
      ]
    : [];

  return (
    <Screen>
      <ScreenHeader title={report.dateLabel} subtitle={t.daily(report.timezone)} />
      <View style={{ flexDirection: "row", gap: space[2], alignItems: "center", flexWrap: "wrap" }}>
        <Badge variant={report.status === "generation_failed" || report.status === "delivery_failed" ? "attention" : "neutral"}>
          {lookup(t.statuses, report.status) ?? report.statusLabel}
        </Badge>
      </View>

      {report.hasDocument ? (
        <View style={{ gap: space[2] }}>
          <Button label={t.downloadPdf} variant="secondary" fullWidth loading={busy} onPress={openPdf} />
          {message ? (
            <Text variant="label" color="attention" accessibilityLiveRegion="polite">
              {message}
            </Text>
          ) : null}
        </View>
      ) : null}

      {report.status === "generation_failed" ? (
        <EmptyState
          title={t.failedTitle}
          description={report.errorMessage ?? t.unexpected}
        />
      ) : null}

      {!s && report.status !== "generation_failed" ? (
        <EmptyState
          title={t.notYet}
          description={t.notYetDetail}
        />
      ) : null}

      {s ? (
        <>
          <Card style={{ alignItems: "center", gap: space[2] }}>
            <Text variant="label" color="textMuted">
              {t.closing}
            </Text>
            <Text variant="display" tabular accessibilityLabel={s.closingBalanceRwf === null ? t.closingUnavailable : undefined}>
              {s.closingBalanceRwf === null ? "—" : money(s.closingBalanceRwf)}
            </Text>
            <Text variant="label" color={s.netMovementRwf > 0 ? "moneyPositive" : "textSecondary"} tabular>
              {t.netMovement(formatSignedRwf(s.netMovementRwf))}
            </Text>
          </Card>

          <Section title={t.todayActivity}>
            <View style={{ gap: space[3] }}>
              {inRows(tiles).map((row) => (
                <View key={row[0].label} style={{ flexDirection: "row", gap: space[3] }}>
                  {row.map((tile) => (
                    <StatTile key={tile.label} label={tile.label} value={tile.value} />
                  ))}
                  {row.length === 1 ? <View style={{ flex: 1 }} /> : null}
                </View>
              ))}
            </View>
          </Section>

          <Section title={t.breakdown}>
            {report.categories.length === 0 ? (
              <Text variant="label" color="textMuted">
                {t.noSpending}
              </Text>
            ) : (
              report.categories.map((c) => (
                <View key={c.category} style={{ gap: space[1] }}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between", gap: space[2] }}>
                    <Text variant="bodyStrong">{msg.activity.categoryName(c.category)}</Text>
                    <Text variant="label" color="textSecondary" tabular>
                      {money(c.amountRwf)}
                    </Text>
                  </View>
                  <ProgressBar
                    fraction={shareFraction(c.percentOfSpending)}
                    tone={c.category === "Uncategorized" ? "attention" : "accent"}
                    label={msg.activity.categories.shareOfSpending(msg.activity.categoryName(c.category))}
                  />
                  <Text variant="caption" color="textMuted">
                    {`${countLabel(c.transactionCount)} · ${t.share(Math.round(c.percentOfSpending))}`}
                  </Text>
                </View>
              ))
            )}
          </Section>

          <Section title={t.budgetHealth}>
            {report.budget === null ? (
              <Text variant="label" color="textMuted">
                {t.noBudget}
              </Text>
            ) : (
              report.budget.allocations.map((a) => {
                const status = statusDisplay(a.status);
                const name = lookup(t.allocations, a.type) ?? a.label;
                return (
                  <View key={a.type} style={{ gap: space[1] }}>
                    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: space[2] }}>
                      <Text variant="bodyStrong">{name}</Text>
                      <Badge variant={status.variant}>{status.label}</Badge>
                    </View>
                    <ProgressBar
                      fraction={barFraction(a)}
                      tone={a.status === "healthy" ? "positive" : a.status === "insufficient_data" ? "accent" : "attention"}
                      label={t.budgetUsed(name)}
                    />
                    <Text variant="label" color="textSecondary" tabular>
                      {`${t.ofTarget(money(a.actualMinor), money(a.targetMinor))} · ${
                        a.remainingMinor >= 0 ? t.left(money(a.remainingMinor)) : t.over(money(-a.remainingMinor))
                      }`}
                    </Text>
                  </View>
                );
              })
            )}
          </Section>

          <Section title={t.trends}>
            {report.trends.length === 0 ? (
              <Text variant="label" color="textMuted">
                {t.noTrends}
              </Text>
            ) : (
              report.trends.map((trend) => (
                <View
                  key={trend.label}
                  accessible
                  accessibilityLabel={`${t.server(trend.label)} ${trendValue(trend.valueLabel)}${
                    trend.changePercent === null ? "" : `, ${signedPercent(trend.changePercent)} ${toneWord(trend.tone, trend.changePercent)}`.trimEnd()
                  }`}
                  style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: space[2] }}
                >
                  <Text variant="label" color="textMuted">
                    {t.server(trend.label)}
                  </Text>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: space[2] }}>
                    <Text variant="bodyStrong" tabular>
                      {trendValue(trend.valueLabel)}
                    </Text>
                    {trend.changePercent !== null ? (
                      <Text variant="caption" color={toneColor(trend.tone)} tabular>
                        {signedPercent(trend.changePercent)}
                      </Text>
                    ) : null}
                  </View>
                </View>
              ))
            )}
          </Section>

          <Section title={t.watchOuts}>
            {report.alerts.length === 0 ? (
              <Text variant="label" color="textMuted">
                {t.noAlerts}
              </Text>
            ) : (
              report.alerts.map((a) => (
                <Text key={a.id} variant="label" color={a.tone === "attention" ? "attention" : "textSecondary"}>
                  {a.message}
                </Text>
              ))
            )}
          </Section>

          <Section title={t.outlook}>
            {report.forecast ? (
              <View style={{ gap: space[1] }}>
                <Text variant="label">
                  {t.projection(money(report.forecast.projectedMonthEndSpendRwf))}
                </Text>
                <Text variant="caption" color="textMuted">
                  {t.server(report.forecast.disclaimer)}
                </Text>
              </View>
            ) : (
              <Text variant="label" color="textMuted">
                {t.noProjection}
              </Text>
            )}
          </Section>

          {report.insights ? (
            <Section title={t.insights}>
              <Text variant="label">{report.insights.summary}</Text>
              {report.insights.observations.map((o) => (
                <Text key={o} variant="label" color="textSecondary">
                  {`• ${o}`}
                </Text>
              ))}
              <Text variant="caption" color="textMuted">
                {t.aiNote}
              </Text>
            </Section>
          ) : null}

          <Text variant="caption" color="textMuted" style={{ textAlign: "center" }}>
            {t.period(report.dateLabel, report.generatedLabel ?? "—")}
          </Text>
        </>
      ) : null}
    </Screen>
  );
}
