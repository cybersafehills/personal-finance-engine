import { serverText } from "@/features/insights/server-text";
import { useLocale } from "@/i18n/store";
import { useMessages } from "@/i18n/messages";
import Feather from "@expo/vector-icons/Feather";
import { useLocalSearchParams } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { FoldFigure } from "@/components/brand/FoldFigure";
import { Button, Card, EmptyState, FilterBar, ProgressBar, Screen, ScreenHeader, Text } from "@/components/ds";
import { fetchForecast, FORECAST_DAYS, type ForecastDays, type WalletForecast } from "@/features/insights/forecast";
import { fetchIntelligence, type Intelligence } from "@/features/insights/intelligence";
import { LockedFeature } from "@/features/plan/LockedFeature";
import { loadPlan } from "@/features/plan/queries";
import { featureGate } from "../../../../web/shared/plan-gate";
import { OutlookAdSlot } from "@/features/insights/OutlookAdSlot";
import { OutlookCard } from "@/features/insights/OutlookCard";
import { OutlookChart } from "@/features/insights/OutlookChart";
import { OwnAccountPrompt } from "@/features/insights/OwnAccountPrompt";
import { isSection, ScrollToSection, useJumpToSection, useSectionAnchors, type SectionAnchors } from "@/features/insights/ScrollToSection";
import { SectionShell, toneColors } from "@/features/insights/SectionShell";
import {
  commitmentLine, datedPayments, formatPlain, largePaymentLine, largePaymentsTitle, outlookFor, paceStory,
  repeatingLine, repeatingMonthlyTotal, repeatingTitle, sectionPlan, walkRows, worstOutlook,
  type SectionId, type SectionPlan,
} from "@/features/insights/story";
import { DismissButton } from "@/features/banners/DismissButton";
import { useFirstVisit } from "@/features/insights/useFirstVisit";
import { WhyThisInsight } from "@/features/insights/WhyThisInsight";
import { usePrivacy } from "@/features/privacy/PrivacyProvider";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { useQuery } from "@/hooks/useQuery";
import { formatDateTime } from "@/lib/kigali-time";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { space } from "@/theme/tokens";

// Your money outlook: the full page behind Home's summary. Four sections, each answering one question -
// will my money last, how is my spending this month, is anything unusually big, what repeats every
// month. They are ordered by how much each needs YOUR attention (red, amber, blue, green), and Home's
// rows open this page at the matching section. Every number is an estimate from your own ledger and is
// labelled as one; nothing here is advice. Written to be read by anyone from a teenager to a grandparent.

export default function Forecast() {
  const { activeId } = useActiveSpace();
  const msg = useMessages();
  // Keyed by Space so a switch never shows the previous Space's figures.
  return activeId ? <ForecastForSpace key={activeId} workspaceId={activeId} /> : (
    <Screen><ScreenHeader title={msg.insights.outlook.title} /><Text variant="label" color="textMuted">{msg.common.loading}</Text></Screen>
  );
}

function ForecastForSpace({ workspaceId }: { workspaceId: string }) {
  const { section } = useLocalSearchParams<{ section?: string }>();
  const [days, setDays] = useState<ForecastDays>(30);
  const [walletId, setWalletId] = useState<string | null>(null);
  const { amountsHidden, fullPrivacy } = usePrivacy();
  const hidden = amountsHidden || fullPrivacy;
  const msg = useMessages();
  const t = msg.insights.outlook;
  const locale = useLocale();
  const loadForecast = useCallback(() => fetchForecast({ workspaceId, accountId: null, days }), [workspaceId, days]);
  const forecast = useQuery(loadForecast, `${workspaceId}|${days}`);
  const loadFacts = useCallback(() => fetchIntelligence(workspaceId), [workspaceId]);
  const facts = useQuery(loadFacts, workspaceId);

  const result = forecast.data;
  const factsData = facts.data?.ok ? facts.data : null;
  const allWallets = result && result.ok ? result.wallets : [];
  // A wallet picker only when there is a choice; filtering is local (one request covers every wallet).
  const wallets = walletId ? allWallets.filter((w) => w.id === walletId) : allWallets;
  const estimatesIncome = allWallets.some((w) => w.estimatesIncome);
  const unavailable = result && !result.ok && result.reason === "unavailable";
  // Only a plan denial shows the lock; a 404 ("not available yet") keeps its own message.
  const loadPlanState = useCallback(() => loadPlan(workspaceId), [workspaceId]);
  const planState = useQuery(loadPlanState, `${workspaceId}|plan`);
  const gate = planState.data ? featureGate("cash_flow_forecast", planState.data.plan) : null;
  const locked = unavailable && gate?.state === "locked" ? gate : null;
  const computedAt = result && result.ok ? result.computedAt : new Date().toISOString();

  const outlooks = useMemo(() => wallets.map((w) => outlookFor(w, days, hidden, computedAt)), [wallets, days, hidden, computedAt, locale]);
  const pace = factsData?.baseline ? paceStory(factsData.baseline, hidden) : null;
  const plan = useMemo(
    () => sectionPlan({ outlook: worstOutlook(outlooks), pace, largeCount: factsData?.anomalies.length ?? 0, repeatCount: factsData?.recurring.length ?? 0 }),
    [outlooks, pace, factsData],
  );

  // One anchor per section, so a row on Home (or a "jump to" chip) can scroll straight to it.
  const anchors = useSectionAnchors();
  // Sections appear and reorder as the two answers arrive, so a deep link waits for both.
  const settled = !forecast.loading && !facts.loading;

  const body: Record<SectionId, React.ReactNode> = {
    outlook: <OutlookSection wallets={wallets} outlooks={outlooks} days={days} hidden={hidden} showNames={allWallets.length > 1} />,
    pace: pace && factsData?.baseline ? <PaceSection pace={pace} data={factsData} hidden={hidden} /> : null,
    large: factsData ? <LargeSection data={factsData} hidden={hidden} /> : null,
    repeat: factsData ? <RepeatSection data={factsData} hidden={hidden} /> : null,
  };
  const META: Record<SectionId, { icon: React.ComponentProps<typeof Feather>["name"]; title: string; subtitle: string }> = {
    outlook: { icon: "calendar", title: t.nextDays(days), subtitle: t.willLast },
    pace: { icon: "bar-chart-2", title: t.spendingTitle, subtitle: t.spendingSubtitle },
    large: { icon: "alert-circle", title: t.checkTitle, subtitle: t.checkSubtitle },
    repeat: { icon: "repeat", title: t.repeatTitle, subtitle: t.repeatSubtitle },
  };

  return (
    <Screen>
      <ScreenHeader title={t.title} subtitle={t.pageSubtitle} />
      <ScrollToSection section={section} ready={settled} available={plan.map((p) => p.id)} anchors={anchors} />
      <Intro deepLinked={isSection(section)} />

      {allWallets.length > 1 ? (
        <View style={{ gap: space[1] }}>
          <Text variant="caption" color="textMuted">{t.whichWallet}</Text>
          <FilterBar label={msg.insights.overview.wallet} allLabel={msg.insights.overview.allWallets} showLabel={false} options={allWallets.map((w) => ({ value: w.id, label: w.name }))} value={walletId} onChange={setWalletId} />
        </View>
      ) : null}

      <View style={{ gap: space[1] }}>
        <Text variant="caption" color="textMuted">{t.howFar}</Text>
        <FilterBar label={t.howFar} allLabel={null} showLabel={false} options={FORECAST_DAYS.map((d) => ({ value: String(d), label: t.dayChoice(d) }))} value={String(days)} onChange={(v) => v && setDays(Number(v) as ForecastDays)} />
      </View>

      {!result && forecast.loading ? (
        <Text variant="label" color="textMuted" accessibilityLiveRegion="polite">{t.working}</Text>
      ) : locked ? (
        <LockedFeature
          description={msg.paid.locked.forecast.description}
          includes={msg.paid.locked.forecast.includes}
          nextPlan={locked.nextPlan}
        />
      ) : unavailable ? (
        <EmptyState title={result.message} />
      ) : (forecast.error || (result && !result.ok)) ? (
        <EmptyState title={result && !result.ok ? result.message : t.loadFailed}
          action={<Button label={msg.common.tryAgain} variant="secondary" onPress={() => { forecast.refresh(); facts.refresh(); }} />} />
      ) : result && result.ok && wallets.length === 0 ? (
        <EmptyState illustration={<FoldFigure pose="thinking" height={112} />} title={t.notEnoughTitle} description={t.notEnoughBody} />
      ) : null}

      {plan.length > 0 ? <AtAGlance plan={plan} titles={META} anchors={anchors} /> : null}
      {result && result.ok ? <Text variant="caption" color="textMuted">{t.workedOut(formatDateTime(result.computedAt))}</Text> : null}

      {plan.map((item, index) => (
        <View key={item.id} style={{ gap: space[3] }}>
          <SectionShell tone={item.tone} icon={META[item.id].icon} title={META[item.id].title} subtitle={META[item.id].subtitle} anchor={anchors[item.id]}>
            {body[item.id]}
            {item.id === "outlook" && estimatesIncome ? <OwnAccountPrompt onChanged={() => { forecast.refresh(); facts.refresh(); }} /> : null}
          </SectionShell>
          {index === 0 ? <OutlookAdSlot /> : null}
        </View>
      ))}
      {plan.length === 0 && settled ? <OutlookAdSlot /> : null}

      <Text variant="caption" color="textMuted">
        {t.disclaimer}
      </Text>
    </Screen>
  );
}

/** "What is this page?" - open the first time someone visits, one tap away afterwards. */
function Intro({ deepLinked }: { deepLinked: boolean }) {
  const { first, dismiss } = useFirstVisit("oneledger.outlook.intro.v1");
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const t = useMessages().insights.outlook;
  const banners = useMessages().insights.banners;
  // Someone who came for one section (a Home row) stays collapsed: an intro that loads late would push
  // the section they are scrolling to out of view.
  if (!((first && !deepLinked) || open)) {
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={t.whatIsThis} hitSlop={12} onPress={() => setOpen(true)}>
        <Text variant="caption" color="accent">{t.whatIsThis}</Text>
      </Pressable>
    );
  }
  return (
    <Card style={{ gap: space[2] }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space[2] }}>
        <Text variant="bodyStrong" style={{ flex: 1 }}>{t.whatYouCanDo}</Text>
        <DismissButton label={banners.pageIntro} onPress={() => { dismiss(); setOpen(false); }} style={{ marginVertical: -10, marginRight: -10 }} />
      </View>
      <Text color="textSecondary">{t.intro}</Text>
      {[
        ["calendar", t.introLast],
        ["bar-chart-2", t.introCompare],
        ["alert-circle", t.introSpot],
        ["repeat", t.introRepeat],
      ].map(([icon, line]) => (
        <View key={line} style={{ flexDirection: "row", gap: space[2], alignItems: "flex-start" }}>
          <Feather name={icon as "calendar"} size={16} color={colors.textMuted} style={{ marginTop: 3 }} />
          <Text style={{ flex: 1 }}>{line}</Text>
        </View>
      ))}
      <Text variant="caption" color="textMuted">{t.introFoot}</Text>
      <Button label={t.gotIt} variant="secondary" size="sm" onPress={() => { dismiss(); setOpen(false); }} />
    </Card>
  );
}

/** A one-line summary and a tap-to-jump strip, most important first. */
function AtAGlance({ plan, titles, anchors }: { plan: SectionPlan[]; titles: Record<SectionId, { title: string }>; anchors: SectionAnchors }) {
  const onJump = useJumpToSection(anchors); // read inside <Screen>: that is where the scroll view provides it
  const { colors } = useTheme();
  const styles = useStyles();
  const msg = useMessages().insights;
  const counts = plan.reduce<Record<string, number>>((acc, p) => ({ ...acc, [p.tone]: (acc[p.tone] ?? 0) + 1 }), {});
  const summary = (["urgent", "check", "info", "good"] as const).filter((tone) => counts[tone]).map((tone) => `${counts[tone]} ${msg.story.status[tone].toLowerCase()}`).join(" · ");
  return (
    <View style={{ gap: space[2] }}>
      <Text variant="bodyStrong" accessibilityLiveRegion="polite">{summary}</Text>
      <View style={styles.strip}>
        {plan.map((p) => {
          const t = toneColors(colors, p.tone);
          return (
            <Pressable key={p.id} accessibilityRole="button" accessibilityLabel={msg.outlook.jumpA11y(titles[p.id].title, msg.story.status[p.tone])} onPress={() => onJump(p.id)}
              style={({ pressed }) => [styles.jump, { backgroundColor: t.wash, borderColor: t.ink }, pressed && { opacity: 0.6 }]}>
              <Feather name={t.icon} size={14} color={t.ink} />
              <Text variant="caption" style={{ color: t.ink, fontWeight: "600" }}>{titles[p.id].title}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Section 1: will my money last? Verdict, picture, the step-by-step sum, then dated payments. */
function OutlookSection({ wallets, outlooks, days, hidden, showNames }: { wallets: WalletForecast[]; outlooks: ReturnType<typeof outlookFor>[]; days: number; hidden: boolean; showNames: boolean }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useMessages().insights.outlook;
  return (
    <>
      {wallets.map((wallet, i) => {
        const outlook = outlooks[i];
        const walk = walkRows(wallet, days, hidden);
        const items = datedPayments(wallet);
        return (
          <View key={wallet.id} style={{ gap: space[3] }}>
            {showNames ? <Text variant="bodyStrong">{wallet.name}</Text> : null}
            <OutlookCard outlook={outlook} />
            <OutlookChart wallet={wallet} days={days} runsOutInDays={outlook.runsOutInDays} />

            <View style={styles.panel}>
              <Text variant="bodyStrong">{t.howWeGet(days)}</Text>
              {walk.map((row) => {
                const last = row.key === "end";
                return (
                  <View key={row.key} style={[styles.walkRow, last && { paddingTop: space[2], borderTopWidth: 1, borderTopColor: colors.borderStrong }]} accessible accessibilityLabel={`${row.label}: ${row.text}. ${row.hint}`}>
                    <View style={{ flexShrink: 1 }}>
                      <Text variant={last ? "bodyStrong" : "body"}>{row.label}</Text>
                      <Text variant="caption" color="textMuted">{row.hint}</Text>
                    </View>
                    <Text variant={last ? "bodyStrong" : "body"} tabular>{row.text}</Text>
                  </View>
                );
              })}
              <WhyThisInsight
                basis={[
                  t.basisStart,
                  t.basisDated,
                  t.basisEveryday,
                  wallet.estimatesIncome ? t.basisIncome : t.basisNoIncome,
                ]}
                period={t.walkPeriod(days)}
                method={t.walkMethod}
              />
            </View>

            <View style={styles.panel}>
              <Text variant="bodyStrong">{t.datedTitle(days)}</Text>
              {items.length === 0 ? (
                <Text variant="caption" color="textMuted">{t.noDated}</Text>
              ) : items.map((item) => (
                <View key={`${item.day}-${item.label}`} style={styles.walkRow} accessible accessibilityLabel={t.datedA11y(item.day, serverText(item.label), commitmentLine(item.delta, hidden))}>
                  <View style={{ flexShrink: 1 }}>
                    <Text>{serverText(item.label)}</Text>
                    <Text variant="caption" color="textMuted">{t.inDays(item.day)}</Text>
                  </View>
                  <Text tabular color={item.delta < 0n ? "textPrimary" : "moneyPositive"} style={{ textAlign: "right", flexShrink: 1 }}>{commitmentLine(item.delta, hidden)}</Text>
                </View>
              ))}
            </View>
          </View>
        );
      })}
    </>
  );
}

function PaceSection({ pace, data, hidden }: { pace: ReturnType<typeof paceStory>; data: Intelligence; hidden: boolean }) {
  const styles = useStyles();
  const t = useMessages().insights.outlook;
  return (
    <>
      <Text variant="heading" color={pace.tone === "watch" ? "attention" : pace.tone === "good" ? "moneyPositive" : "textPrimary"}>{pace.title}</Text>
      <Text color="textSecondary">{pace.sentence}</Text>
      {!hidden ? (
        <View style={styles.panel}>
          <View style={{ gap: 4 }}>
            <Text variant="caption" color="textMuted">{t.soFar(formatPlain(pace.spent))}</Text>
            <ProgressBar label={t.spentSoFarLabel} fraction={pace.fraction >= 1 ? 1 : pace.fraction} tone={pace.tone === "watch" ? "attention" : "accent"} />
          </View>
          <View style={{ gap: 4 }}>
            <Text variant="caption" color="textMuted">{t.usuallyByNow(formatPlain(pace.usual))}</Text>
            <ProgressBar label={t.usuallyLabel} fraction={pace.fraction > 1 ? 1 / pace.fraction : 1} tone="positive" />
          </View>
        </View>
      ) : null}
      <WhyThisInsight basis={data.baseline!.basis.map(serverText)} period={t.pacePeriod(data.baseline!.monthsCompared)}
        method={t.paceMethod} />
    </>
  );
}

function LargeSection({ data, hidden }: { data: Intelligence; hidden: boolean }) {
  const t = useMessages().insights.outlook;
  return (
    <>
      <Text variant="bodyStrong">{largePaymentsTitle(data.anomaliesTotal)}</Text>
      {data.anomalies.map((a) => {
        const line = largePaymentLine(a, hidden);
        return (
          <View key={`${a.counterparty}:${a.occurredAt}`} style={{ gap: 2 }} accessible accessibilityLabel={`${line.who}. ${line.detail}`}>
            <Text>{line.who}</Text>
            <Text variant="caption" color="textSecondary">{line.detail}</Text>
          </View>
        );
      })}
      {data.anomaliesTotal > data.anomalies.length ? <Text variant="caption" color="textMuted">{t.andMore(data.anomaliesTotal - data.anomalies.length)}</Text> : null}
      <Text variant="caption" color="textMuted">{t.nothingToDo}</Text>
      <WhyThisInsight
        basis={[t.largeBasis1, t.largeBasis2, t.largeBasis3]}
        period={t.largePeriod} method={t.largeMethod} />
    </>
  );
}

function RepeatSection({ data, hidden }: { data: Intelligence; hidden: boolean }) {
  const t = useMessages().insights.outlook;
  return (
    <>
      <Text variant="bodyStrong">{repeatingTitle(data.recurringTotal)}</Text>
      {!hidden && data.recurring.length === data.recurringTotal ? <Text color="textSecondary">{t.together(formatPlain(repeatingMonthlyTotal(data.recurring)))}</Text> : null}
      {data.recurring.map((p) => {
        const line = repeatingLine(p, hidden);
        return (
          <View key={`${p.counterparty}:${p.category ?? ""}`} style={{ gap: 2 }} accessible accessibilityLabel={`${line.who}. ${line.detail}`}>
            <Text>{line.who}</Text>
            <Text variant="caption" color="textSecondary">{line.detail}</Text>
          </View>
        );
      })}
      {data.recurringTotal > data.recurring.length ? <Text variant="caption" color="textMuted">{t.andMore(data.recurringTotal - data.recurring.length)}</Text> : null}
      <WhyThisInsight
        basis={[t.repeatBasis1, t.repeatBasis2, t.repeatBasis3]}
        period={t.repeatPeriod} method={t.repeatMethod} />
    </>
  );
}

const useStyles = makeStyles((c) => StyleSheet.create({
  strip: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  jump: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 36, paddingHorizontal: space[3], borderRadius: 999, borderWidth: 1 },
  panel: { backgroundColor: c.background, borderRadius: 12, padding: space[3], gap: space[2] },
  walkRow: { flexDirection: "row", justifyContent: "space-between", gap: space[3] },
}));
