import { CreditNotice } from "@/features/plan/CreditNotice";
import { File } from "expo-file-system";
import { bearerPost } from "@/api/bearer";
import { router } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, View } from "react-native";

import { fetchBills } from "@/api/mobile-api";
import { Badge, Button, Card, EmptyState, FilterBar, Screen, ScreenHeader, Text, SkeletonRows } from "@/components/ds";
import { useQuery } from "@/hooks/useQuery";
import { space } from "@/theme/tokens";
import { useMessages } from "@/i18n/messages";
import { bearerText, serverDates } from "@/features/bills/server-words";
import { statusText } from "@/features/bills/words";

// The few statuses worth a shortcut. "" is every document.
const FILTERS = ["", "needs_review", "approved", "processing_failed"] as const;

// The invoices and receipts in the Space you are viewing, newest first. Upload here;
// reviewing and matching stay on the web. Statuses and dates come from the server.
export default function Bills() {
  const m = useMessages();
  const words = m.planning.bills;
  const [status, setStatus] = useState<string>("");
  const load = useCallback(() => fetchBills(status || undefined), [status]);
  const { data, loading, refresh } = useQuery(load);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  async function upload() {
    setUploading(true); setMessage(null);
    try {
      const selection = await File.pickFileAsync({ mimeTypes: ["application/pdf", "image/jpeg", "image/png"] });
      if (selection.canceled) return;
      const file = selection.result;
      if ((file.size ?? 0) > 2 * 1024 * 1024) { setMessage(words.tooBig); return; }
      const response = await bearerPost("/api/mobile/bills", { filename: file.name, base64: await file.base64() });
      if (response.kind !== "response" || response.status !== 200) throw new Error("upload");
      const result = (response.body as { result?: { ok: boolean; id?: string; error?: string } })?.result;
      if (!result?.ok || !result.id) { setMessage(result?.error ? bearerText(result.error, "document") : words.uploadFailed); return; }
      refresh(); router.push({ pathname: "/bill/[id]", params: { id: result.id } });
    } catch { setMessage(words.uploadError); }
    finally { setUploading(false); }
  }

  return (
    <Screen>
      <ScreenHeader title={words.title} subtitle={words.subtitle} />
      <CreditNotice kind="extractions" />

      <Button label={words.upload} loading={uploading} disabled={uploading} onPress={upload} />
      {message && <Text color="attention" accessibilityLiveRegion="polite">{message}</Text>}
      <FilterBar label={words.status} allLabel={null} options={FILTERS.map((value) => ({ value, label: words.filters[value || "all"] }))} value={status} onChange={(v) => setStatus(v ?? "")} showLabel={false} />

      {loading && !data ? (
        <SkeletonRows count={5} label={m.common.loading} />
      ) : data && !data.ok ? (
        <EmptyState
          title={bearerText(data.message, "bills")}
          action={
            data.reason === "unavailable" ? undefined : (
              <Button label={m.common.tryAgain} variant="secondary" onPress={refresh} />
            )
          }
        />
      ) : data && data.bills.length === 0 ? (
        <EmptyState
          variant="setup"
          title={status ? words.nothing : words.noDocuments}
          description={
            status
              ? words.noneWithStatus
              : words.emptyDescription
          }
        />
      ) : data ? (
        <>
          {data.bills.map((bill) => (
            <Pressable
              key={bill.id}
              accessibilityRole="button"
              accessibilityLabel={`${bill.filename}, ${statusText(bill.status, bill.statusLabel)}`}
              onPress={() => router.push({ pathname: "/bill/[id]", params: { id: bill.id } })}
            >
              <Card style={{ gap: space[1] }}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space[2] }}>
                  <Text variant="bodyStrong" style={{ flexShrink: 1 }}>
                    {bill.filename}
                  </Text>
                  <Badge variant={bill.tone}>{statusText(bill.status, bill.statusLabel)}</Badge>
                </View>
                <Text variant="caption" color="textMuted">
                  {words.uploaded(serverDates(bill.uploadedLabel))}
                  {bill.pageCount ? ` · ${words.pages(bill.pageCount)}` : ""}
                </Text>
              </Card>
            </Pressable>
          ))}
          {data.hasMore ? (
            <Text variant="caption" color="textMuted">
              {words.more}
            </Text>
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}
