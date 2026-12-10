import { useCallback, useState } from "react";
import { Share } from "react-native";
import { Button, Card, EmptyState, QrCode, Screen, ScreenHeader, Text, TextField } from "@/components/ds";
import { useQuery } from "@/hooks/useQuery";
import { applyReferral, loadReferrals } from "@/features/referrals/actions";
export default function Referrals() {
  const load = useCallback(() => loadReferrals(), []);
  const { data, loading, error, refresh } = useQuery(load);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function apply() {
    if (busy) return;
    setBusy(true);
    try { setMessage(await applyReferral(code.trim()) ? "Your invitation was recorded." : "This invitation is inactive or your account is not eligible."); }
    catch { setMessage("Couldn't apply your invitation. Please try again."); }
    finally { setBusy(false); refresh(); }
  }
  return <Screen>
    <ScreenHeader title="Invite friends" subtitle="Share OneLedger with someone you know." />
    <Card><Text>Referral rewards are not active. Invitations do not earn credits or change your subscription.</Text></Card>
    {loading && !data ? <Text>Loading invitations…</Text> : error ? <EmptyState title={error} action={<Button label="Try again" onPress={refresh} />} /> : !data?.available ? <Text>No referral campaign is currently available.</Text> : <>
      <Text variant="heading">{data.campaign}</Text>
      {data.url ? <><QrCode value={data.url} label="Your OneLedger invitation" /><Text selectable>{data.url}</Text><Button label="Share invitation" onPress={() => { Share.share({ message: `Join me on OneLedger: ${data.url}` }).catch(() => setMessage("Sharing is unavailable.")); }} /></> : <Text>Sharing links are not configured yet.</Text>}
      <Text variant="heading">Your invitations</Text>
      {data.history.length ? data.history.map(row => <Text key={row.status}>{row.status}: {row.count}</Text>) : <Text>No invitations recorded yet.</Text>}
    </>}
    <TextField label="Invitation code" value={code} onChangeText={setCode} autoCapitalize="none" autoCorrect={false} maxLength={32} />
    <Text variant="caption">Apply an invitation within seven days of creating and verifying your account.</Text>
    <Button label={busy ? "Applying…" : "Apply invitation"} disabled={busy || !/^[0-9a-f]{32}$/.test(code.trim())} onPress={apply} />
    {message ? <Text accessibilityLiveRegion="polite">{message}</Text> : null}
  </Screen>;
}
