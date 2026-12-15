import { useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";

import { Badge, Button, Card, EmptyState, Screen, ScreenHeader, Text, TextField } from "@/components/ds";
import { createKeyTracker } from "@/features/pay/key";
import { loadSupportRequest, markSupportSeen, sendSupportMessage, type SupportDetail } from "@/features/support/api";
import { BODY_MAX, categoryLabel, statusLabel, statusVariant } from "@/features/support/model";
import { useQuery } from "@/hooks/useQuery";
import { space } from "@/theme/tokens";

// One request: the private thread with support, the resolution summary once
// there is one, and the reply / reopen box. Message text renders as plain text.

function when(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export default function SupportRequestScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const load = useCallback(async (): Promise<SupportDetail> => {
    const res = await loadSupportRequest(id);
    if (!res.ok) throw new Error(res.message);
    return res.value;
  }, [id]);
  const { data, loading, error, refresh } = useQuery(load, `support-${id}`);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const keys = useRef(createKeyTracker());

  // Opening the thread clears the "new reply" marker.
  useEffect(() => {
    if (data) void markSupportSeen(data.id);
  }, [data?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function send(kind: "reply" | "reopen") {
    if (busy || !data) return;
    if (!text.trim()) {
      setProblem("Write a message first.");
      return;
    }
    setBusy(true);
    setProblem(null);
    const token = keys.current.keyFor(`${kind}:${text.trim()}`);
    const res = await sendSupportMessage(data.id, kind, token, text);
    setBusy(false);
    if (res.ok) {
      setText("");
      refresh();
    } else setProblem(res.message);
  }

  return (
    <Screen>
      {loading && !data ? (
        <Text variant="label" color="textMuted" accessibilityLiveRegion="polite">Loading…</Text>
      ) : error && !data ? (
        <EmptyState title={error} action={<Button label="Try again" variant="secondary" onPress={refresh} />} />
      ) : data ? (
        <>
          <ScreenHeader title={data.subject} subtitle={`${data.ref} · ${categoryLabel(data.category)}`} />
          <View style={{ flexDirection: "row", gap: space[2] }}><Badge variant={statusVariant(data.status)}>{statusLabel(data.status)}</Badge></View>
          {data.status === "waiting_for_you" ? <Card><Text variant="body">Support needs more information from you. Reply below.</Text></Card> : null}
          {data.resolutionSummary ? (
            <Card style={{ gap: space[1] }}>
              <Text variant="bodyStrong" accessibilityRole="header">How this was resolved</Text>
              <Text variant="body" selectable>{data.resolutionSummary}</Text>
            </Card>
          ) : null}
          <View style={{ gap: space[2] }} accessibilityLabel="Conversation">
            {data.messages.map((m) => (
              <Card key={m.id} style={{ gap: space[1], alignSelf: m.author === "customer" ? "flex-end" : "flex-start", maxWidth: "92%" }}>
                <Text variant="caption" color="textMuted">{m.author === "customer" ? "You" : "OneLedger Support"} · {when(m.createdAt)}</Text>
                <Text variant="body" selectable>{m.body}</Text>
              </Card>
            ))}
          </View>
          {data.canReply || data.canReopen ? (
            <View style={{ gap: space[2] }}>
              <TextField label={data.canReply ? "Your reply" : "What is still wrong?"} value={text} onChangeText={setText} maxLength={BODY_MAX} multiline />
              <Text variant="caption" color="textMuted">Please don&apos;t include passwords, PINs or verification codes.</Text>
              {problem ? <Text variant="label" color="attention" accessibilityRole="alert" accessibilityLiveRegion="assertive">{problem}</Text> : null}
              <Button label={busy ? "Sending…" : data.canReply ? "Send reply" : "Reopen request"} disabled={busy} onPress={() => send(data.canReply ? "reply" : "reopen")} />
            </View>
          ) : (
            <Text variant="body" color="textSecondary">This request is closed. If you still need help, start a new request from Help &amp; support.</Text>
          )}
        </>
      ) : null}
    </Screen>
  );
}
