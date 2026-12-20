import { router } from "expo-router";
import { Pressable, View } from "react-native";

import { Badge, Button, Card, EmptyState, Screen, ScreenHeader, Text } from "@/components/ds";
import { loadSupportRequests, type SupportSummary } from "@/features/support/api";
import { categoryLabel, statusLabel, statusVariant } from "@/features/support/model";
import { useQuery } from "@/hooks/useQuery";
import { space } from "@/theme/tokens";
import { useMessages } from "@/i18n/messages";
import { getLocale, INTL_TAG } from "@/i18n";

// Help & support: the person's own requests, newest activity first, and the
// way to start a new one. Only requests they opened are ever returned.

function when(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString(INTL_TAG[getLocale()], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export default function SupportHome() {
  const t = useMessages().account.support;
  const { data, loading, error, refresh } = useQuery(async (): Promise<SupportSummary[]> => {
    const res = await loadSupportRequests();
    if (!res.ok) throw new Error(res.message);
    return res.value;
  }, "support-requests");

  return (
    <Screen>
      <ScreenHeader title={t.title} subtitle={t.intro} />
      <Button label={t.newRequest} onPress={() => router.push("/support/new")} />
      {loading && !data ? (
        <Text variant="label" color="textMuted" accessibilityLiveRegion="polite">{t.loadingList}</Text>
      ) : error && !data ? (
        <EmptyState title={error} action={<Button label={t.tryAgain} variant="secondary" onPress={refresh} />} />
      ) : data && data.length === 0 ? (
        <EmptyState title={t.emptyTitle} description={t.emptyBody} />
      ) : (
        <View style={{ gap: space[2] }}>
          {data?.map((r) => (
            <Pressable
              key={r.id}
              accessibilityRole="button"
              accessibilityLabel={t.rowA11y(r.subject, statusLabel(r.status), r.hasUnreadReply, r.needsYourReply)}
              onPress={() => router.push({ pathname: "/support/[id]", params: { id: r.id } })}
              style={{ minHeight: 44 }}
            >
              <Card style={{ gap: space[1] }}>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[2], alignItems: "center" }}>
                  <Text variant="bodyStrong" style={{ flexShrink: 1 }}>{r.subject}</Text>
                  <Badge variant={statusVariant(r.status)}>{statusLabel(r.status)}</Badge>
                  {r.hasUnreadReply ? <Badge variant="accent">{t.newReply}</Badge> : null}
                </View>
                <Text variant="caption" color="textMuted">{r.ref} · {categoryLabel(r.category)} · {when(r.updatedAt)}</Text>
                {r.latest ? <Text variant="body" color="textSecondary" numberOfLines={2}>{r.latest.author === "staff" ? t.supportPrefix : t.youPrefix}{r.latest.preview}</Text> : null}
              </Card>
            </Pressable>
          ))}
        </View>
      )}
    </Screen>
  );
}
