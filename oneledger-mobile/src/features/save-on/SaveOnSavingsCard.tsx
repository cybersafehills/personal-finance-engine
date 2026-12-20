import Feather from "@expo/vector-icons/Feather";
import { router } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { fetchSaveOnSavings } from "@/api/mobile-api";
import { FoldFigure } from "@/components/brand/FoldFigure";
import { Button, Card, Text } from "@/components/ds";
import { getPayConfigCache } from "@/features/pay/config-cache";
import { usePrivacy } from "@/features/privacy/PrivacyProvider";
import { useQuery } from "@/hooks/useQuery";
import { formatDateTime } from "@/lib/kigali-time";
import { useMessages } from "@/i18n/messages";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { radii, space } from "@/theme/tokens";

import { FeeCompare } from "./FeeCompare";
import { rwf } from "./format";
import {
  DEFAULT_SAVINGS_PERIOD,
  hasSavingsActivity,
  periodOf,
  SAVINGS_PERIODS,
  savedPercent,
  type SaveOnSavings,
  type SavingsPeriodKey,
} from "./savings";

const HIDDEN = "••••";

/**
 * What Save On has saved in transfer fees: on Insights and Reports (full) and Home
 * (compact: one row, only once there is something to say). The Save On screen draws the
 * same overview from the same read. Hidden unless the server says Save On is on, and
 * hidden if the savings can't be read: a section that can't be trusted is never shown as
 * a made-up zero.
 */
export function SaveOnSavingsCard({ compact = false }: { compact?: boolean }) {
  // Checked before anything loads, so a screen without Save On never even asks.
  if (getPayConfigCache()?.paySplits !== true) return null;
  return <Loaded compact={compact} />;
}

/** The savings report, or null while it is unknown, unreadable or Save On is off. */
export function useSaveOnSavings(): SaveOnSavings | null {
  const on = getPayConfigCache()?.paySplits === true;
  const load = useCallback(async () => (on ? fetchSaveOnSavings() : null), [on]);
  const { data } = useQuery(load);
  return data && data.ok ? data.savings : null;
}

function Loaded({ compact }: { compact: boolean }) {
  const savings = useSaveOnSavings();
  if (!savings) return null;
  if (compact) return <Compact savings={savings} />;
  return hasSavingsActivity(savings) ? <SaveOnOverview savings={savings} linkToPage /> : <Empty />;
}

function Compact({ savings }: { savings: SaveOnSavings }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { amountsHidden } = usePrivacy();
  const words = useMessages().planning.saveOn;
  const S = words.savings;
  if (!hasSavingsActivity(savings)) return null;
  const saved = amountsHidden ? HIDDEN : rwf(periodOf(savings, "30d").savedMinor);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={S.compactLabel(S.title, amountsHidden ? null : saved, S.seeAll)}
      onPress={() => router.push("/save-on")}
      style={({ pressed }) => [styles.tile, pressed && styles.tilePressed]}
    >
      <View style={styles.tileIcon}>
        <Feather name="percent" size={18} color={colors.accent} />
      </View>
      <View style={styles.grow}>
        <Text variant="label" color="textSecondary">{S.title}</Text>
        <Text variant="caption" color="textMuted">{S.lastMonth}</Text>
      </View>
      <Text variant="heading" color="moneyPositive" tabular>{saved}</Text>
      <Feather name="chevron-right" size={18} color={colors.textMuted} />
    </Pressable>
  );
}

function Empty() {
  const styles = useStyles();
  const words = useMessages().planning.saveOn;
  const S = words.savings;
  return (
    <Card style={styles.empty} accessibilityLabel={S.title}>
      <FoldFigure pose="seated" height={88} />
      <Text variant="bodyStrong">{S.none}</Text>
      <Text variant="label" color="textSecondary" style={styles.centre}>{S.emptyBody}</Text>
      <Button label={words.learnMore} variant="ghost" onPress={() => router.push("/save-on")} />
    </Card>
  );
}

/** The saved figure for a chosen window, the fee comparison behind it, and the latest savings. */
export function SaveOnOverview({ savings, linkToPage = false }: { savings: SaveOnSavings; linkToPage?: boolean }) {
  const styles = useStyles();
  const { amountsHidden } = usePrivacy();
  const [key, setKey] = useState<SavingsPeriodKey>(DEFAULT_SAVINGS_PERIOD);
  const words = useMessages().planning.saveOn;
  const S = words.savings;
  const p = periodOf(savings, key);
  const label = words.periods[key].label;
  const show = (v: string) => (amountsHidden ? HIDDEN : rwf(v));
  const percent = amountsHidden ? null : savedPercent(p);
  return (
    <Card style={styles.overview} accessibilityLabel={S.title}>
      <View style={styles.band}>
        <View style={styles.grow} accessibilityLiveRegion="polite">
          <Text variant="label" color="textSecondary">{S.title}</Text>
          {p.plans === 0 ? (
            <Text variant="title">{S.none}</Text>
          ) : (
            <Text variant="display" tabular adjustsFontSizeToFit numberOfLines={1}>{show(p.savedMinor)}</Text>
          )}
          <Text variant="caption" color="textSecondary">
            {p.plans === 0 ? label : `${label} · ${S.plans(p.plans, p.transfers)}`}
          </Text>
        </View>
        <FoldFigure pose="spending-review" height={104} />
      </View>

      <View style={styles.body}>
        {/* All seven windows stay in view: they wrap instead of scrolling off the edge. */}
        <View style={styles.periods}>
          {SAVINGS_PERIODS.map((x) => {
            const selected = x.key === key;
            return (
              <Pressable
                key={x.key}
                accessibilityRole="button"
                accessibilityLabel={selected ? S.selected(words.periods[x.key].label) : words.periods[x.key].label}
                accessibilityState={{ selected }}
                onPress={() => setKey(x.key)}
                hitSlop={4}
                style={[styles.period, selected && styles.periodOn]}
              >
                <Text variant="caption" color={selected ? "onSolid" : "textSecondary"}>{words.periods[x.key].short}</Text>
              </Pressable>
            );
          })}
        </View>

        {p.plans > 0 ? (
          <>
            <FeeCompare
              oneFeeMinor={p.wouldHavePaidMinor}
              partsFeeMinor={p.paidMinor}
              keepMinor={p.savedMinor}
              parts={p.transfers}
              partsLabel={words.compare.inParts}
              hidden={amountsHidden}
            />
            {percent !== null ? <Text variant="caption" color="textMuted">{S.percentKept(percent)}</Text> : null}
          </>
        ) : null}

        {savings.inProgress.plans > 0 ? (
          <View style={styles.progress}>
            <Text variant="label" color="textSecondary">
              {S.inProgress(savings.inProgress.plans, show(savings.inProgress.expectedSavingMinor))}
            </Text>
          </View>
        ) : null}

        {savings.recent.length > 0 ? (
          <View>
            <Text variant="bodyStrong">{S.recentTitle}</Text>
            {savings.recent.map((r) => (
              <View key={r.planId} style={styles.recent}>
                <View style={styles.grow}>
                  <Text variant="label" tabular>{S.recentRow(show(r.totalMinor), r.transfers)}</Text>
                  <Text variant="caption" color="textMuted">{formatDateTime(r.completedAt)}</Text>
                </View>
                <Text variant="label" color="moneyPositive" tabular>{S.saved(show(r.savedMinor))}</Text>
              </View>
            ))}
          </View>
        ) : null}

        <Text variant="caption" color="textMuted">{S.estimate}</Text>
        {linkToPage ? <Button label={words.learnMore} variant="ghost" onPress={() => router.push("/save-on")} /> : null}
      </View>
    </Card>
  );
}

const useStyles = makeStyles((c) => StyleSheet.create({
  grow: { flex: 1, minWidth: 0, gap: 2 },
  centre: { textAlign: "center" },
  tile: { flexDirection: "row", alignItems: "center", gap: space[3], minHeight: 64, paddingHorizontal: space[4], paddingVertical: space[3], borderRadius: radii.card, borderWidth: 1, borderColor: c.borderSubtle, backgroundColor: c.surface },
  tilePressed: { backgroundColor: c.accentBg },
  tileIcon: { width: 36, height: 36, borderRadius: radii.pill, alignItems: "center", justifyContent: "center", backgroundColor: c.accentBg },
  empty: { alignItems: "center", gap: space[2], paddingVertical: space[4] },
  overview: { paddingHorizontal: 0, paddingVertical: 0, overflow: "hidden" },
  band: { flexDirection: "row", alignItems: "center", gap: space[3], backgroundColor: c.accentBg, padding: space[4] },
  body: { padding: space[4], gap: space[4] },
  periods: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  period: { minHeight: 36, justifyContent: "center", paddingHorizontal: space[3], borderRadius: radii.pill, borderWidth: 1, borderColor: c.borderStrong },
  periodOn: { backgroundColor: c.accentSolid, borderColor: c.accentSolid },
  progress: { backgroundColor: c.background, borderRadius: radii.control, padding: space[3] },
  recent: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space[2], paddingVertical: space[2], borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.borderSubtle },
}));
