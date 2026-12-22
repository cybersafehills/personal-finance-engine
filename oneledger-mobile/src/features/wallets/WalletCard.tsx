import { useRef, useState } from "react";
import { View } from "react-native";

import { WalletLogo } from "@/components/brand/ProviderLogo";
import { Badge, Button, Card, Text, TextField } from "@/components/ds";
import { asOfText, balanceText, PROVIDER_LABEL, parseBalanceInput, reasonText, STATUS_LABEL, STATUS_MEANING, STATUS_VARIANT } from "@/features/wallets/display";
import { recordBalance } from "@/features/wallets/record";
import type { Wallet } from "@/features/wallets/types";
import { useMessages } from "@/i18n/messages";
import { amountKeyboard, amountReading, amountRefusal } from "@/lib/amount-input";
import { space } from "@/theme/tokens";

import { usePrivacy } from "@/features/privacy/PrivacyProvider";
export function WalletCard({ wallet: w, onSaved }: { wallet: Wallet; onSaved: () => void }) {
  const { amountsHidden } = usePrivacy();
  const m = useMessages().spaces.wallets;
  const t = m.card;
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false); // a fast double tap records one balance
  const [error, setError] = useState<string | null>(null);
  const decimals = w.currency === "RWF" ? 0 : 2;
  const asOf = asOfText(w);

  async function save() {
    if (inFlight.current) return;
    const minor = parseBalanceInput(text, decimals);
    if (minor === null) {
      setError(decimals === 0 ? t.wholeNumber : amountRefusal(text, w.currency, t.amountExample));
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setError(null);
    let res;
    try { res = await recordBalance({ accountId: w.id, amountMinor: minor }); }
    catch { setError(t.saveFailed); return; }
    finally { inFlight.current = false; setBusy(false); }
    if (!res.ok) {
      setError(res.message);
      return;
    }
    setEditing(false);
    setText("");
    onSaved();
  }

  return (
    <Card style={{ gap: space[2] }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space[3] }}>
        <WalletLogo provider={w.provider} name={w.name} size={44} />
        <Text variant="bodyStrong" style={{ flex: 1 }}>
          {w.name}
        </Text>
        <Badge variant={STATUS_VARIANT[w.balance.status]}>{STATUS_LABEL[w.balance.status]}</Badge>
      </View>
      <Text variant="caption" color="textMuted">
        {PROVIDER_LABEL[w.provider] ?? m.wallet}
        {w.isPrimary ? ` · ${m.mainWallet}` : ""}
      </Text>
      <Text variant="title" tabular accessibilityLabel={amountsHidden ? t.balanceHidden : `${amountsHidden ? "••••••" : balanceText(w)}, ${STATUS_LABEL[w.balance.status]}`}>
        {amountsHidden ? "••••••" : balanceText(w)}
      </Text>
      {asOf ? (
        <Text variant="caption" color="textMuted">
          {asOf}
        </Text>
      ) : null}
      <Text variant="label" color="textSecondary">
        {STATUS_MEANING[w.balance.status]}
      </Text>
      {w.balance.reasons.map((r) => (
        <Text key={r} variant="caption" color="textMuted">
          {reasonText(r)}
        </Text>
      ))}

      {editing ? (
        <View style={{ gap: space[2], marginTop: space[2] }}>
          <TextField
            label={t.yourBalance(w.currency)}
            help={amountReading(text, w.currency) ?? t.help}
            value={text}
            onChangeText={setText}
            keyboardType={amountKeyboard(w.currency)}
            autoComplete="off"
            error={error ?? undefined}
          />
          <Button label={t.save} loading={busy} onPress={save} fullWidth />
          <Button label={t.cancel} variant="ghost" onPress={() => { setEditing(false); setError(null); }} />
        </View>
      ) : (
        <Button label={t.checked} variant="secondary" onPress={() => setEditing(true)} />
      )}
    </Card>
  );
}
