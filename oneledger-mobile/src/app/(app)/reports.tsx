import { getMessages, lookup, useMessages } from "@/i18n/messages";
import { ActionProblem, type Problem } from "@/features/plan/ActionProblem";
import { CreditNotice } from "@/features/plan/CreditNotice";
import { router } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, View } from "react-native";

import { bearerPost } from "@/api/bearer";
import { fetchReports } from "@/api/mobile-api";
import { Badge, Button, Card, EmptyState, Screen, Text, SkeletonRows } from "@/components/ds";
import { useQuery } from "@/hooks/useQuery";
import {DocumentsHeader,DocumentHero} from "@/features/documents/DocumentUI";
import { GuideAnchor } from "@/features/guides/GuideAnchor";
import { GuideSuggestion } from "@/features/guides/GuideSuggestion";
import { SaveOnSavingsCard } from "@/features/save-on/SaveOnSavingsCard";
import { space } from "@/theme/tokens";

// Your daily financial reports, newest first. Each is an immutable snapshot the
// server generated; dates are formatted on the server in the report's own timezone.
export default function Reports() {
  const msg = useMessages();
  const t = msg.activity.reports;
  const load = useCallback(() => fetchReports(), []);
  const { data, loading, refresh } = useQuery(load);
  const [generating, setGenerating] = useState(false);
  const [generationMessage, setGenerationMessage] = useState<Problem | null>(null);
  async function generate() {
    setGenerating(true);
    setGenerationMessage(null);
    try {
      const response = await bearerPost("/api/mobile/reports", {});
      if (response.kind !== "response" || response.status !== 200) throw new Error("generation");
      const result = (response.body as { result?: { status?: string; reportRunId?: string } })?.result;
      if ((result?.status === "generated" || result?.status === "already_exists") && result.reportRunId) {
        refresh();
        router.push({ pathname: "/report/[id]", params: { id: result.reportRunId } });
      } else setGenerationMessage(result?.status === "credits_exhausted" ? { message: getMessages().paid.allowances.reportUsed, plan: true } : { message: getMessages().activity.reports.generationFailed });
    } catch { setGenerationMessage({ message: getMessages().activity.reports.generateError }); }
    finally { setGenerating(false); }
  }

  return (
    <Screen>
      <DocumentsHeader tab="reports" />
      <GuideSuggestion id="documents" enabled={data?.ok === true} />
      <CreditNotice kind="reports" />
      <GuideAnchor id="page-reports"><DocumentHero title={t.heroTitle} detail={t.heroDetail} action={data?.ok&&data.reports.length ? t.openLatest : t.manageDaily} onPress={()=>data?.ok&&data.reports.length?router.push({pathname:"/report/[id]",params:{id:data.reports[0].id}}):router.push("/report-settings")} /></GuideAnchor>
      <Button label={t.generate} loading={generating} disabled={generating} onPress={generate} />
      <ActionProblem problem={generationMessage} />
      {/* Save On: fees saved by sending in parts, as its own section. Absent when Save On is off. */}
      <SaveOnSavingsCard />
      <Text variant="bodyStrong">{t.recent}</Text>

      {loading && !data ? (
        <SkeletonRows count={5} label={msg.common.loading} />
      ) : data && !data.ok ? (
        <EmptyState
          title={data.message}
          action={
            data.reason === "unavailable" ? undefined : (
              <Button label={msg.common.tryAgain} variant="secondary" onPress={refresh} />
            )
          }
        />
      ) : data && data.reports.length === 0 ? (
        <EmptyState
          variant="setup"
          title={t.none}
          description={t.noneDetail}
          action={<Button label={t.manageDaily} variant="secondary" onPress={()=>router.push('/report-settings')}/>}
        />
      ) : data ? (
        data.reports.map((report) => (
          <Pressable
            key={report.id}
            accessibilityRole="button"
            accessibilityLabel={`${report.dateLabel}, ${lookup(t.statuses, report.status) ?? report.statusLabel}`}
            onPress={() => router.push({ pathname: "/report/[id]", params: { id: report.id } })}
          >
            <Card style={{ gap: space[1],padding:14 }}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space[2] }}>
                <Text variant="bodyStrong" style={{fontSize:14}}>{report.dateLabel}</Text>
                <Badge variant={report.status === "generation_failed" || report.status === "delivery_failed" ? "attention" : "neutral"}>
                  {lookup(t.statuses, report.status) ?? report.statusLabel}
                </Badge>
              </View>
              <Text variant="caption" color="textMuted">
                {report.generatedLabel ? t.generated(report.generatedLabel) : t.notGenerated}
              </Text>
            </Card>
          </Pressable>
        ))
      ) : null}
    </Screen>
  );
}
