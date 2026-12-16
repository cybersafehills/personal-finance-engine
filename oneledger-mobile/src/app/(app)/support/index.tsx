import { router } from "expo-router";
import { Pressable, View } from "react-native";

import { Badge, Button, Card, EmptyState, Screen, ScreenHeader, Text } from "@/components/ds";
import { loadSupportRequests, type SupportSummary } from "@/features/support/api";
import { categoryLabel, statusLabel, statusVariant } from "@/features/support/model";
import { useQuery } from "@/hooks/useQuery";
import { space } from "@/theme/tokens";

// Help & support: the person's own requests, newest activity first, and the
// way to start a new one. Only requests they opened are ever returned.

function when(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export default function SupportHome() {
  const { data, loading, error, refresh } = useQuery(async (): Promise<SupportSummary[]> => {
    const res = await loadSupportRequests();
    if (!res.ok) throw new Error(res.message);
    return res.value;
  }, "support-requests");

  return (
    <Screen>
      <ScreenHeader title="Help & support" subtitle="Ask OneLedger Support about anything to do with your account or the app. Only you and authorised OneLedger Support staff can see your requests." />
      <Button label="New request" onPress={() => router.push("/support/new")} />
      {loading && !data ? (
        <Text variant="label" color="textMuted" accessibilityLiveRegion="polite">Loading your requests…</Text>
      ) : error && !data ? (
        <EmptyState title={error} action={<Button label="Try again" variant="secondary" onPress={refresh} />} />
      ) : data && data.length === 0 ? (
        <EmptyState title="No requests yet" description="When you contact support, your requests and our replies appear here." />
      ) : (
        <View style={{ gap: space[2] }}>
          {data?.map((r) => (
            <Pressable
              key={r.id}
              accessibilityRole="button"
              accessibilityLabel={`${r.subject}. ${statusLabel(r.status)}.${r.hasUnreadReply ? " New reply from support." : ""}${r.needsYourReply ? " Support needs more information from you." : ""}`}
              onPress={() => router.push({ pathname: "/support/[id]", params: { id: r.id } })}
              style={{ minHeight: 44 }}
            >
              <Card style={{ gap: space[1] }}>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[2], alignItems: "center" }}>
                  <Text variant="bodyStrong" style={{ flexShrink: 1 }}>{r.subject}</Text>
                  <Badge variant={statusVariant(r.status)}>{statusLabel(r.status)}</Badge>
                  {r.hasUnreadReply ? <Badge variant="accent">New reply</Badge> : null}
                </View>
                <Text variant="caption" color="textMuted">{r.ref} · {categoryLabel(r.category)} · {when(r.updatedAt)}</Text>
                {r.latest ? <Text variant="body" color="textSecondary" numberOfLines={2}>{r.latest.author === "staff" ? "Support: " : "You: "}{r.latest.preview}</Text> : null}
              </Card>
            </Pressable>
          ))}
        </View>
      )}
    </Screen>
  );
}
