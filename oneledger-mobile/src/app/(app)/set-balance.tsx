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
import { radii, space } from "@/theme/tokens";

// "What's your balance right now?" - one short screen that gets a new person
// from "—" to a number. It reuses the wallet's own "I checked my balance"
// statement (append-only, never shown as Confirmed) and, when there is no
// wallet yet, adds one first. Opened from Home's balance card, from a new
// account, and once after setup for anyone who skipped Automatic Tracking.

const NEW_WALLET_KINDS = [
  { value: "mtn_momo", label: "MTN MoMo" },
  { value: "airtel_money", label: "Airtel Money" },
  { value: "bank", label: "Bank" },
  { value: "cash", label: "Cash" },
] as const;

export default function SetBalance() {
  const params = useLocalSearchParams<{ accountId?: string; first?: string }>();
  const accountId = typeof params.accountId === "string" && params.accountId ? params.accountId : null;
  const firstRun = params.first === "1";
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
    catch { setError(`Couldn't open the dialer. Dial ${c} yourself, then type the balance here.`); }
  }

  async function save() {
    const minor = parseBalanceInput(text, decimals);
    if (minor === null) {
      setError(decimals === 0 ? "Enter a whole number, like 78,900." : "Enter an amount, like 78,900.50.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      let id = target?.id ?? createdId;
      if (!id && !creating) { setError("That wallet couldn't be found."); return; }
      if (!id) {
        const label = PROVIDER_LABEL[kind] ?? "My wallet";
        const made = await addWallet({ name: label, provider: kind, currency: "RWF" });
        if (!made.ok || !("id" in made) || !made.id) {
          setError(("message" in made && made.message) || "Couldn't add your wallet. Try again.");
          return;
        }
        id = made.id;
        setCreatedId(id);
      }
      const res = await recordBalance({ accountId: id, amountMinor: minor });
      if (!res.ok) { setError(res.message); return; }
      done();
    } catch {
      setError("Couldn't save your balance. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const failed = wallets.error || (wallets.data && !wallets.data.ok);
  return (
    <Screen>
      <ScreenHeader
        title="What's your balance right now?"
        subtitle={firstRun ? "One last thing: your balance shows on Home straight away." : "Type what your wallet shows, and Home shows it straight away."}
      />
      {failed ? (
        <Card style={{ gap: space[2] }}>
          <Text color="attention">{wallets.error ?? (wallets.data && !wallets.data.ok ? wallets.data.message : "Your wallets are unavailable.")}</Text>
          <Button label="Try again" variant="secondary" onPress={wallets.refresh} />
        </Card>
      ) : !list ? (
        <SkeletonBlock height={220} radius={radii.card} />
      ) : missing ? (
        <Card style={{ gap: space[2] }}>
          <Text>That wallet isn&apos;t in this Space any more.</Text>
          <Button label="Back" variant="secondary" onPress={done} />
        </Card>
      ) : (
        <View style={{ gap: space[4] }}>
          {creating ? (
            <View style={{ gap: space[2] }}>
              <Text variant="label" color="textSecondary">Which wallet is it?</Text>
              <SegmentedControl label="Kind of wallet" value={kind} onChange={(v) => setKind(v)} options={NEW_WALLET_KINDS.map((k) => ({ value: k.value, label: k.label }))} />
              <Text variant="caption" color="textMuted">We&apos;ll add it as your wallet. You can rename it or add others later.</Text>
            </View>
          ) : list.length > 1 && !accountId ? (
            <View style={{ gap: space[2] }}>
              <Text variant="label" color="textSecondary">Wallet</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[2] }}>
                {list.map((w) => <Chip key={w.id} label={w.name} selected={target?.id === w.id} onPress={() => { setChosenId(w.id); setError(null); }} />)}
              </View>
            </View>
          ) : target ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: space[3] }}>
              <WalletLogo provider={target.provider} name={target.name} size={36} />
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong">{target.name}</Text>
                {target.balance.amountMinor !== null ? <Text variant="caption" color="textMuted">Last known: {balanceText(target)}</Text> : null}
              </View>
            </View>
          ) : null}

          {code ? (
            <Card style={{ gap: space[2] }}>
              <Text variant="bodyStrong">Not sure? Check it in a few seconds</Text>
              <Text color="textSecondary">Dial {code} and follow the steps. Your PIN stays with MTN; we never see it.</Text>
              <Button label={`Dial ${code}`} variant="secondary" onPress={() => void dial(code)} accessibilityHint="Opens your phone's dialer" />
            </Card>
          ) : null}

          <TextField
            label={`Your balance now (${currency})`}
            value={text}
            onChangeText={(v) => { setText(v); if (error) setError(null); }}
            keyboardType={decimals === 0 ? "number-pad" : "decimal-pad"}
            autoComplete="off"
            placeholder={decimals === 0 ? "e.g. 78,900" : "e.g. 78,900.50"}
            autoFocus={!code}
            error={error ?? undefined}
            help="We'll keep it up to date from your transactions and MoMo messages."
          />
          <Button label="Save my balance" fullWidth loading={busy} disabled={!text.trim()} onPress={() => void save()} />
          <Button label={firstRun ? "Skip for now" : "Not now"} variant="ghost" fullWidth disabled={busy} onPress={done} />
        </View>
      )}
    </Screen>
  );
}
