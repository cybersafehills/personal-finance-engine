import { useMessages } from "@/i18n/messages";
import { useCallback, useState } from "react";

import { supabase } from "@/api/supabase";
import { Button, Card, Text } from "@/components/ds";
import { useQuery } from "@/hooks/useQuery";

async function countActiveShares(): Promise<number> {
  if (!supabase) return 0;
  const { count, error } = await supabase
    .from("payment_request_payers")
    .select("id", { count: "exact", head: true })
    .eq("share_photo", true)
    .is("revoked_at", null);
  // An older database has no such table: then there is nothing to stop.
  return error ? 0 : (count ?? 0);
}

/** Profile → stop showing your photo on payments you already shared it with. */
export function StopSharingCard() {
  const load = useCallback(() => countActiveShares(), []);
  const { data, refresh } = useQuery(load);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const msg = useMessages();
  const t = msg.activity.photos;
  if (!data && !message) return null;

  async function stop() {
    if (!supabase || busy) return;
    setBusy(true);
    const { error } = await supabase.rpc("revoke_my_shared_photos");
    setBusy(false);
    setConfirming(false);
    setMessage(
      error
        ? t.stopFailed
        : t.stopped,
    );
    if (!error) refresh();
  }

  return (
    <Card style={{ gap: 12 }}>
      <Text variant="heading">{t.cardTitle}</Text>
      {data ? (
        <>
          <Text variant="caption" color="textMuted">
            {t.sharedOn(data)}
          </Text>
          <Button
            label={confirming ? t.confirmStop : t.stop}
            variant="secondary"
            fullWidth
            loading={busy}
            onPress={() => (confirming ? void stop() : setConfirming(true))}
          />
          {confirming ? <Button label={msg.common.cancel} variant="ghost" fullWidth disabled={busy} onPress={() => setConfirming(false)} /> : null}
        </>
      ) : null}
      {message ? (
        <Text variant="caption" accessibilityRole="alert">
          {message}
        </Text>
      ) : null}
    </Card>
  );
}
