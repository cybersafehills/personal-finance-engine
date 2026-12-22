import * as Linking from "expo-linking";
import { router, useLocalSearchParams } from "expo-router";
import { useRef, useState } from "react";
import { View } from "react-native";

import { WalletLogo } from "@/components/brand/ProviderLogo";
import { Button, Card, Chip, Screen, ScreenHeader, SkeletonBlock, Text, TextField } from "@/components/ds";
import { buildTelHref } from "@/features/ussd/capability";
import { balanceCheckCode, pickBalanceTarget } from "@/features/wallets/balance-prompt";
import { balanceText, parseBalanceInput } from "@/features/wallets/display";
import { recordBalance } from "@/features/wallets/record";
import { missingKinds, useWalletSetupData } from "@/features/wallets/setup-data";
import { WalletSetup } from "@/features/wallets/WalletSetup";
import { plansVisible } from "@/features/plan/visibility";
import { getMessages, useMessages } from "@/i18n/messages";
import { amountReading, amountRefusal } from "@/lib/amount-input";
import { radii, space } from "@/theme/tokens";

// "What's your balance right now?" - one short screen that gets a new person
// from "—" to a number. It reuses the wallet's own "I checked my balance"
// statement (append-only, never shown as Confirmed). With no wallet yet, or when
// adding another, it is WalletSetup: any mix of MTN, Airtel, bank and cash.
// Opened from Home's balance card and from a new account, and once after setup
// when its wallets page could not load.

export default function SetBalance() {
  const params = useLocalSearchParams<{ accountId?: string; first?: string }>();
  const accountId = typeof params.accountId === "string" && params.accountId ? params.accountId : null;
  const firstRun = params.first === "1";
  const w = useMessages().balance;
  const { list, extras, failed, message, refresh } = useWalletSetupData();

  const [chosenId, setChosenId] = useState<string | null>(accountId);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false); // a double tap records one balance
  // Kept once decided: the list grows while wallets are saved, and the page must stay.
  const [adding, setAdding] = useState(false);
  if (!adding && list && extras && !accountId && (list.length === 0 || (firstRun && missingKinds(extras.said, list).length > 0))) setAdding(true);

  const target = list ? pickBalanceTarget(list, chosenId) : null;
  const missing = !!list && !!accountId && !target;
  const provider = target?.provider;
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
    if (inFlight.current) return;
    const minor = parseBalanceInput(text, decimals);
    if (minor === null) {
      setError(decimals === 0 ? w.wholeNumber : amountRefusal(text, currency, w.amountCents));
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setError(null);
    let saved = false;
    try {
      if (!target) { setError(w.walletMissing); return; }
      const res = await recordBalance({ accountId: target.id, amountMinor: minor });
      if (!res.ok) { setError(res.message); return; }
      saved = true;
      done();
    } catch {
      setError(w.saveFailed);
    } finally {
      // Once saved the screen is closing: a late second tap must not save again.
      if (!saved) {
        inFlight.current = false;
        setBusy(false);
      }
    }
  }

  return (
    <Screen>
      <ScreenHeader
        title={adding ? w.setupTitle : w.title}
        subtitle={adding ? w.setupBody : firstRun ? w.subtitleFirst : w.subtitle}
      />
      {adding && list && extras ? (
        <WalletSetup
          existing={list}
          said={extras.said}
          free={extras.free}
          finish={firstRun}
          skipLabel={firstRun ? w.skip : w.notNow}
          onDone={done}
          onSkip={done}
          onSeePlans={plansVisible() ? () => router.push("/plan-billing") : undefined}
        />
      ) : failed ? (
        <Card style={{ gap: space[2] }}>
          <Text color="attention">{message ?? w.unavailable}</Text>
          <Button label={w.tryAgain} variant="secondary" onPress={refresh} />
        </Card>
      ) : !list || (!extras && !accountId && !list.length) ? (
        <SkeletonBlock height={220} radius={radii.card} />
      ) : missing ? (
        <Card style={{ gap: space[2] }}>
          <Text>{w.gone}</Text>
          <Button label={w.back} variant="secondary" onPress={done} />
        </Card>
      ) : (
        <View style={{ gap: space[4] }}>
          {list.length > 1 && !accountId ? (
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
            help={amountReading(text, currency) ?? w.help}
          />
          <Button label={w.save} fullWidth loading={busy} disabled={!text.trim()} onPress={() => void save()} />
          {accountId ? null : <Button label={w.addAnother} variant="secondary" fullWidth disabled={busy} onPress={() => setAdding(true)} />}
          <Button label={firstRun ? w.skip : w.notNow} variant="ghost" fullWidth disabled={busy} onPress={done} />
        </View>
      )}
    </Screen>
  );
}
