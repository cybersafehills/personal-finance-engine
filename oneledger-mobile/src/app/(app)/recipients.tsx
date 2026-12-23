import { useCallback, useState } from "react";
import { Alert, View } from "react-native";

import { FoldFigure } from "@/components/brand/FoldFigure";
import { Payee } from "@/features/pay/FlowParts";
import { Badge, Button, Card, Chip, EmptyState, Screen, ScreenHeader, SegmentedControl, Text, TextField, SkeletonRows } from "@/components/ds";
import { formatLocalMsisdn } from "@/features/pay/target";
import {
  createTrustedRecipient,
  deleteTrustedRecipient,
  getTrustedRecipients,
  setRecipientTrust,
  type TrustedRecipient } from "@/features/pay/recipients";
import { useQuery } from "@/hooks/useQuery";
import { space } from "@/theme/tokens";
import { useMessages } from "@/i18n/messages";
import { serverText } from "@/features/pay/server-text";

// Saved recipients, as on the web's /pay/recipients: people and merchants you pay
// often, so Pay can fill them in. "Trusted" is your own mark that you've checked
// the details; it never authorizes anything.
export default function Recipients() {
  const m = useMessages().pay;
  const load = useCallback(() => getTrustedRecipients(), []);
  const { data, loading, error, refresh } = useQuery(load);
  const [adding, setAdding] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  async function toggleTrust(r: TrustedRecipient) {
    setNote((await setRecipientTrust(r.id, !r.trusted)) ? null : m.recipients.updateFailed);
    refresh();
  }

  function confirmRemove(r: TrustedRecipient) {
    Alert.alert(m.recipients.removeTitle(r.name), m.recipients.removeBody, [
      { text: m.common.cancel, style: "cancel" },
      {
        text: m.common.remove,
        style: "destructive",
        onPress: async () => {
          setNote((await deleteTrustedRecipient(r.id)) ? null : m.recipients.removeFailed);
          refresh();
        } },
    ]);
  }

  return (
    <Screen>
      <ScreenHeader title={m.recipients.title} subtitle={m.recipients.subtitle} />

      {adding ? (
        <AddForm
          onDone={() => {
            setAdding(false);
            refresh();
          }}
          onCancel={() => setAdding(false)}
        />
      ) : (
        <Button label={m.recipients.add} onPress={() => setAdding(true)} />
      )}
      {note ? (
        <Text variant="label" color="attention" accessibilityRole="alert">
          {note}
        </Text>
      ) : null}

      {loading && !data ? (
        <SkeletonRows count={5} label={m.common.loading} />
      ) : error && !data ? (
        <EmptyState title={serverText(error)} action={<Button label={m.common.tryAgain} variant="secondary" onPress={refresh} />} />
      ) : data && data.length === 0 ? (
        <EmptyState variant="setup" illustration={<FoldFigure pose="seated" height={104} />} title={m.recipients.emptyTitle} description={m.recipients.emptyBody} />
      ) : (
        (data ?? []).map((r) => (
          <Card key={r.id} style={{ gap: space[2] }}>
            <Payee
              name={r.name}
              detail={r.msisdn ? formatLocalMsisdn(r.msisdn) : r.merchantCode ? m.common.merchantNumber(r.merchantCode) : r.accountReference ? m.recipients.account(r.accountReference) : ""}
              merchant={!!r.merchantCode}
              bill={r.kind === "meter" || r.kind === "biller"}
            />
            {r.trusted ? <Badge variant="positive">{m.recipients.trustedBadge}</Badge> : null}
            <View style={{ flexDirection: "row", gap: space[2] }}>
              <Button
                label={r.trusted ? m.recipients.removeTrust : m.recipients.markTrusted}
                variant="secondary"
                accessibilityLabel={r.trusted ? m.recipients.removeTrustFrom(r.name) : m.recipients.markTrustedName(r.name)}
                onPress={() => toggleTrust(r)}
              />
              <Button label={m.common.remove} variant="ghost" accessibilityLabel={m.recipients.removeName(r.name)} onPress={() => confirmRemove(r)} />
            </View>
          </Card>
        ))
      )}
    </Screen>
  );
}

function AddForm({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const m = useMessages().pay;
  const [kind, setKind] = useState<"phone" | "merchant">("phone");
  const [name, setName] = useState("");
  const [number, setNumber] = useState("");
  const [relationship, setRelationship] = useState("");
  const [trusted, setTrusted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const failure = await createTrustedRecipient({ name, kind, number, relationship, trusted });
    setBusy(false);
    if (failure) setError(failure);
    else onDone();
  }

  return (
    <Card style={{ gap: space[2] }}>
      <SegmentedControl label={m.recipients.who} value={kind} onChange={setKind} options={[{ value: "phone", label: m.recipients.aPerson }, { value: "merchant", label: m.recipients.aMerchant }]} />
      <TextField label={m.recipients.name} value={name} onChangeText={setName} editable={!busy} />
      <TextField
        label={kind === "phone" ? m.recipients.mobile : m.common.merchantCode}
        value={number}
        onChangeText={setNumber}
        keyboardType="phone-pad"
        editable={!busy}
      />
      <TextField label={m.recipients.relationship} value={relationship} onChangeText={setRelationship} editable={!busy} />
      <Chip label={m.recipients.trustedByMe} selected={trusted} onPress={() => setTrusted(!trusted)} />
      {error ? (
        <Text variant="label" color="attention" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      <Button label={m.recipients.save} fullWidth loading={busy} onPress={save} />
      <Button label={m.common.cancel} variant="ghost" onPress={onCancel} />
    </Card>
  );
}
