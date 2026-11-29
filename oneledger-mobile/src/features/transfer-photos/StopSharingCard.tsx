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
  if (!data && !message) return null;

  async function stop() {
    if (!supabase || busy) return;
    setBusy(true);
    const { error } = await supabase.rpc("revoke_my_shared_photos");
    setBusy(false);
    setConfirming(false);
    setMessage(
      error
        ? "Couldn't stop sharing. Check your connection and try again."
        : "Stopped. Recipients see your initials the next time their app refreshes.",
    );
    if (!error) refresh();
  }

  return (
    <Card style={{ gap: 12 }}>
      <Text variant="heading">Photos on payments</Text>
      {data ? (
        <>
          <Text variant="caption" color="textMuted">
            {`You have shared your photo on ${data} ${data === 1 ? "payment" : "payments"}. Stopping is permanent for those payments. Their payment history is unchanged, and new payments still ask each time.`}
          </Text>
          <Button
            label={confirming ? "Yes, stop showing my photo" : "Stop showing my photo on past payments"}
            variant="secondary"
            fullWidth
            loading={busy}
            onPress={() => (confirming ? void stop() : setConfirming(true))}
          />
          {confirming ? <Button label="Cancel" variant="ghost" fullWidth disabled={busy} onPress={() => setConfirming(false)} /> : null}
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
