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

// The few statuses worth a shortcut. "" is every document.
const FILTERS: { label: string; status: string }[] = [
  { label: "All", status: "" },
  { label: "Needs review", status: "needs_review" },
  { label: "Approved", status: "approved" },
  { label: "Failed", status: "processing_failed" },
];

// The invoices and receipts in the Space you are viewing, newest first. Read-only:
// uploading and reviewing stay on the web. Statuses and dates come from the server.
export default function Bills() {
  const [status, setStatus] = useState("");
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
      if ((file.size ?? 0) > 2 * 1024 * 1024) { setMessage("Choose a file under 2 MB, or upload larger documents on the website."); return; }
      const response = await bearerPost("/api/mobile/bills", { filename: file.name, base64: await file.base64() });
      if (response.kind !== "response" || response.status !== 200) throw new Error("upload");
      const result = (response.body as { result?: { ok: boolean; id?: string; error?: string } })?.result;
      if (!result?.ok || !result.id) { setMessage(result?.error ?? "Could not upload the document."); return; }
      refresh(); router.push({ pathname: "/bill/[id]", params: { id: result.id } });
    } catch { setMessage("Couldn't upload that file. Please try again."); }
    finally { setUploading(false); }
  }

  return (
    <Screen>
      <ScreenHeader title="Bills" subtitle="Invoices and receipts in this Space" />
      <CreditNotice kind="extractions" />

      <Button label="Upload bill or invoice" loading={uploading} disabled={uploading} onPress={upload} />
      {message && <Text color="attention" accessibilityLiveRegion="polite">{message}</Text>}
      <FilterBar label="Status" allLabel={null} options={FILTERS.map((f) => ({ value: f.status, label: f.label }))} value={status} onChange={(v) => setStatus(v ?? "")} showLabel={false} />

      {loading && !data ? (
        <SkeletonRows count={5} label="Loading…" />
      ) : data && !data.ok ? (
        <EmptyState
          title={data.message}
          action={
            data.reason === "unavailable" ? undefined : (
              <Button label="Try again" variant="secondary" onPress={refresh} />
            )
          }
        />
      ) : data && data.bills.length === 0 ? (
        <EmptyState
          variant="setup"
          title={status ? "Nothing here" : "No documents yet"}
          description={
            status
              ? "No documents have this status."
              : "Upload an invoice or receipt to review it in OneLedger."
          }
        />
      ) : data ? (
        <>
          {data.bills.map((bill) => (
            <Pressable
              key={bill.id}
              accessibilityRole="button"
              accessibilityLabel={`${bill.filename}, ${bill.statusLabel}`}
              onPress={() => router.push({ pathname: "/bill/[id]", params: { id: bill.id } })}
            >
              <Card style={{ gap: space[1] }}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space[2] }}>
                  <Text variant="bodyStrong" style={{ flexShrink: 1 }}>
                    {bill.filename}
                  </Text>
                  <Badge variant={bill.tone}>{bill.statusLabel}</Badge>
                </View>
                <Text variant="caption" color="textMuted">
                  {`Uploaded ${bill.uploadedLabel}`}
                  {bill.pageCount ? ` · ${bill.pageCount} page${bill.pageCount === 1 ? "" : "s"}` : ""}
                </Text>
              </Card>
            </Pressable>
          ))}
          {data.hasMore ? (
            <Text variant="caption" color="textMuted">
              Showing the newest documents. Older ones are on the web.
            </Text>
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}
