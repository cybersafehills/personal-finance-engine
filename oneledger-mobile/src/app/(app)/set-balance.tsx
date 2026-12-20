import * as Linking from "expo-linking";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { View } from "react-native";

import { fetchWallets } from "@/api/mobile-api";
import { WalletLogo } from "@/components/brand/ProviderLogo";
import { Button, Card, Chip, Screen, ScreenHeader, SegmentedControl, SkeletonBlock, Text, TextField } from "@/components/ds";
import { buildTelHref } from "@/features/ussd/capability";
import { addWallet } from "@/features/wallets/actions";
import { balanceCheckCode, pickBalanceTarget } from "@/features/wallets/balance-prompt";
import { balanceText, PROVIDER_LABEL, parseBalanceInput } from "@/features/wallets/display";
import { recordBalance } from "@/features/wallets/record";
import { useQuery } from "@/hooks/useQuery";
import { getMessages, useMessages } from "@/i18n/messages";
import { radii, space } from "@/theme/tokens";

// "What's your balance right now?" - one short screen that gets a new person
// from "—" to a number. It reuses the wallet's own "I checked my balance"
// statement (append-only, never shown as Confirmed) and, when there is no
// wallet yet, adds one first. Opened from Home's balance card, from a new
// account, and once after setup for anyone who skipped Automatic Tracking.

/** Labels: the catalog's balance.kinds, read when drawn. */
const NEW_WALLET_KINDS = [{ value: "mtn_momo" }, { value: "airtel_money" }, { value: "bank" }, { value: "cash" }] as const;

export default function SetBalance() {
  const params = useLocalSearchParams<{ accountId?: string; first?: string }>();
  const accountId = typeof params.accountId === "string" && params.accountId ? params.accountId : null;
  const firstRun = params.first === "1";
  const w = useMessages().balance;
  const load = useCallback(() => fetchWallets(), []);
  // No cached list: an old "no wallets" answer would offer to add a second one.
  const wallets = useQuery(load);
  const list = wallets.data?.ok ? wallets.data.wallets : null;

  const [chosenId, setChosenId] = useState<string | null>(accountId);
  const [kind, setKind] = useState<(typeof NEW_WALLET_KINDS)[number]["value"]>("mtn_momo");
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // A wallet made on an earlier try is reused, so a retry never adds a second one.
  const [createdId, setCreatedId] = useState<string | null>(null);

  const target = list ? pickBalanceTarget(list, chosenId) : null;
  // A wallet is only ever added when none exists and none was named.
  const creating = !!list && list.length === 0 && !accountId && !createdId;
  const missing = !!list && !!accountId && !target;
  const provider = target?.provider ?? kind;
  const currency = target?.currency ?? "RWF";
  const decimals = currency === "RWF" ? 0 : 2;
  const code = balanceCheckCode(provider);

  function done() {
    if (router.canGoBack()) router.back();
    else router.replace("/");
  }

  async function dial(c: string) {
    try { await Linking.openURL(buildTelHref(c)); }
    catch { setError(getMessages().balance.dialFailed(c)); }
  }

  async function save() {
    const minor = parseBalanceInput(text, decimals);
    if (minor === null) {
      setError(decimals === 0 ? w.wholeNumber : w.amountCents);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      let id = target?.id ?? createdId;
      if (!id && !creating) { setError(w.walletMissing); return; }
      if (!id) {
        const label = PROVIDER_LABEL[kind] ?? w.myWallet;
        const made = await addWallet({ name: label, provider: kind, currency: "RWF" });
        if (!made.ok || !("id" in made) || !made.id) {
          setError(("message" in made && made.message) || w.addFailed);
          return;
        }
        id = made.id;
        setCreatedId(id);
      }
      const res = await recordBalance({ accountId: id, amountMinor: minor });
      if (!res.ok) { setError(res.message); return; }
      done();
    } catch {
      setError(w.saveFailed);
    } finally {
      setBusy(false);
    }
  }

  const failed = wallets.error || (wallets.data && !wallets.data.ok);
  return (
    <Screen>
      <ScreenHeader
        title={w.title}
        subtitle={firstRun ? w.subtitleFirst : w.subtitle}
      />
      {failed ? (
        <Card style={{ gap: space[2] }}>
          <Text color="attention">{wallets.error ?? (wallets.data && !wallets.data.ok ? wallets.data.message : w.unavailable)}</Text>
          <Button label={w.tryAgain} variant="secondary" onPress={wallets.refresh} />
        </Card>
      ) : !list ? (
        <SkeletonBlock height={220} radius={radii.card} />
      ) : missing ? (
        <Card style={{ gap: space[2] }}>
          <Text>{w.gone}</Text>
          <Button label={w.back} variant="secondary" onPress={done} />
        </Card>
      ) : (
        <View style={{ gap: space[4] }}>
          {creating ? (
            <View style={{ gap: space[2] }}>
              <Text variant="label" color="textSecondary">{w.whichWallet}</Text>
              <SegmentedControl label={w.kindOfWallet} value={kind} onChange={(v) => setKind(v)} options={NEW_WALLET_KINDS.map((k) => ({ value: k.value, label: w.kinds[k.value] }))} />
              <Text variant="caption" color="textMuted">{w.addedAsWallet}</Text>
            </View>
          ) : list.length > 1 && !accountId ? (
            <View style={{ gap: space[2] }}>
              <Text variant="label" color="textSecondary">{w.wallet}</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[2] }}>
                {list.map((w) => <Chip key={w.id} label={w.name} selected={target?.id === w.id} onPress={() => { setChosenId(w.id); setError(null); }} />)}
              </View>
            </View>
          ) : target ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: space[3] }}>
              <WalletLogo provider={target.provider} name={target.name} size={36} />
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong">{target.name}</Text>
                {target.balance.amountMinor !== null ? <Text variant="caption" color="textMuted">{w.lastKnown(balanceText(target))}</Text> : null}
              </View>
            </View>
          ) : null}

          {code ? (
            <Card style={{ gap: space[2] }}>
              <Text variant="bodyStrong">{w.checkTitle}</Text>
              <Text color="textSecondary">{w.checkBody(code)}</Text>
              <Button label={w.dial(code)} variant="secondary" onPress={() => void dial(code)} accessibilityHint={w.dialHint} />
            </Card>
          ) : null}

          <TextField
            label={w.field(currency)}
            value={text}
            onChangeText={(v) => { setText(v); if (error) setError(null); }}
            keyboardType={decimals === 0 ? "number-pad" : "decimal-pad"}
            autoComplete="off"
            placeholder={decimals === 0 ? w.placeholderWhole : w.placeholderCents}
            autoFocus={!code}
            error={error ?? undefined}
            help={w.help}
          />
          <Button label={w.save} fullWidth loading={busy} disabled={!text.trim()} onPress={() => void save()} />
          <Button label={firstRun ? w.skip : w.notNow} variant="ghost" fullWidth disabled={busy} onPress={done} />
        </View>
      )}
    </Screen>
  );
}
