import { getMessages, useMessages } from "@/i18n/messages";
import Feather from "@expo/vector-icons/Feather";
import { router } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { Text } from "@/components/ds";
import { DismissButton } from "@/features/banners/DismissButton";
import { useQuery } from "@/hooks/useQuery";
import { radii } from "@/theme/tokens";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";

import { acknowledgeMonthlyReport, loadMonthlyReport } from "./monthly-report";

export function ReportBanner({ userId, spaceId }: { userId: string; spaceId: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const t = useMessages().activity.home;
  const load = useCallback(async () => ({ spaceId, report: await loadMonthlyReport(userId, spaceId) }), [userId, spaceId]);
  const { data } = useQuery(load, { refreshIntervalMs: 300000 });
  const [opened, setOpened] = useState<string | null>(null);
  const report = data && data.spaceId === spaceId ? data.report : null;
  if (!report || opened === report.id) return null;
  const acknowledge = () => {
    setOpened(report.id);
    void acknowledgeMonthlyReport(userId, spaceId, report.id);
  };
  return (
    <View testID="monthly-report-banner" style={styles.banner}>
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t.reportBannerLabel(report.periodLabel)}
      onPress={() => {
        acknowledge();
        router.push("/statements");
      }}
      style={styles.open}
    >
      <View style={styles.icon}><Feather name="pie-chart" size={20} color={colors.onSolid} /></View>
      <Text variant="bodyStrong" style={{ flex: 1 }}>{t.reportBanner(report.periodLabel)}</Text>
      <Feather name="chevron-right" size={20} color={colors.textPrimary} />
    </Pressable>
    <DismissButton label={getMessages().insights.banners.monthlyReport} onPress={acknowledge} />
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  open: { flex: 1, flexDirection: "row", alignItems: "center", gap: 14 },
  banner: { minHeight: 72, flexDirection: "row", alignItems: "center", gap: 4, paddingLeft: 14, paddingRight: 4, paddingVertical: 12, borderRadius: 20, borderCurve: "continuous", backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.borderSubtle, boxShadow: "0 6px 18px rgba(0, 0, 0, 0.07)" },
  icon: { width: 44, height: 44, borderRadius: radii.pill, backgroundColor: colors.accentSolid, alignItems: "center", justifyContent: "center" },
}));
