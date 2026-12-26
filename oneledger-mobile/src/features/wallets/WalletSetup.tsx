import * as Linking from "expo-linking";
import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

import { WalletLogo } from "@/components/brand/ProviderLogo";
import { Button, Card, Chip, Text, TextField } from "@/components/ds";
import { buildTelHref } from "@/features/ussd/capability";
import { getMessages, useMessages } from "@/i18n/messages";
import { amountReading, amountRefusal } from "@/lib/amount-input";
import { space } from "@/theme/tokens";

import { addWallet } from "./actions";
import { balanceCheckCode } from "./balance-prompt";
import { cleanBankNumber } from "./bank-number-format";
import { BankPicker } from "./BankPicker";
import { parseBalanceInput } from "./display";
import { recordBalance } from "./record";
import { FREE_WALLETS, missingKinds, SETUP_KINDS, type SetupKind } from "./setup-data";
import type { Wallet } from "./types";

/** One wallet on the page: a kind to add, or a wallet already here that has no balance yet. */
type Row = { key: string; provider: string; name: string; currency: Wallet["currency"]; kind: SetupKind | null; id: string | null };

/**
 * Adds the wallets a person uses, each with its balance, in one go: MTN MoMo, Airtel Money, a
 * bank and cash. What they said they use during sign-up is already picked. A wallet saved on an
 * earlier try is kept, so trying again never adds it twice.
 */
export function WalletSetup({ existing, said, free, finish = false, finishing = false, skipLabel, onDone, onSkip, onSeePlans }: {
  existing: Wallet[];
  /** The kinds of wallet they said they use. */
  said: readonly string[];
  /** The Space is on Free, which keeps one wallet. */
  free: boolean;
  /** During setup, wallets already here without a balance are finished on the same page. */
  finish?: boolean;
  /** The page around it is saving what comes after. */
  finishing?: boolean;
  skipLabel: string;
  onDone(): void;
  onSkip(): void;
  /** Left out where plans can't be shown. */
  onSeePlans?(): void;
}) {
  const all = useMessages();
  const w = all.balance;
  const words = all.spaces.wallets.bank;
  // Read once: the list grows while saving, and the page must not move under the person.
  const [before] = useState(existing);
  const [picked, setPicked] = useState<SetupKind[]>(() => {
    const missing = missingKinds(said, existing);
    return missing.length || existing.length ? missing : ["mtn_momo"];
  });
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [bankName, setBankName] = useState("");
  const [bankNumber, setBankNumber] = useState("");
  const [numberError, setNumberError] = useState<string | null>(null);
  const [made, setMade] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState<Record<string, true>>({});
  const [refused, setRefused] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const working = useRef(false);

  const nameOf = (kind: SetupKind) => (kind === "bank" && bankName.trim()) || w.kinds[kind];
  const rows: Row[] = [
    ...(finish ? before.filter((wallet) => wallet.balance.status === "unavailable") : []).map((wallet) => ({ key: wallet.id, provider: wallet.provider, name: wallet.name, currency: wallet.currency, kind: null, id: wallet.id })),
    ...picked.map((kind) => ({ key: kind, provider: kind, name: nameOf(kind), currency: "RWF" as const, kind, id: made[kind] ?? null })),
  ];
  const room = Math.max(0, FREE_WALLETS - before.length);
  const overFree = free && picked.length > room;
  const kept = before.length + Object.keys(made).length;

  function toggle(kind: SetupKind) {
    setRefused(null);
    setProblem(null);
    // One already added stays: it is a real wallet now.
    if (!made[kind]) setPicked((now) => (now.includes(kind) ? now.filter((other) => other !== kind) : [...now, kind]));
  }

  function type(key: string, text: string) {
    setAmounts((now) => ({ ...now, [key]: text }));
    setErrors((now) => ({ ...now, [key]: "" }));
  }

  async function dial(code: string) {
    try { await Linking.openURL(buildTelHref(code)); }
    catch { setProblem(getMessages().balance.dialFailed(code)); }
  }

  async function save() {
    if (working.current) return;
    const typed: Record<string, bigint | null> = {};
    const wrong: Record<string, string> = {};
    for (const row of rows) {
      const text = (amounts[row.key] ?? "").trim();
      const decimals = row.currency === "RWF" ? 0 : 2;
      typed[row.key] = text ? parseBalanceInput(text, decimals) : null;
      if (text && typed[row.key] === null) wrong[row.key] = decimals === 0 ? w.wholeNumber : amountRefusal(text, row.currency, w.amountCents);
    }
    setErrors(wrong);
    const badNumber = picked.includes("bank") && !made.bank && !!bankNumber.trim() && !cleanBankNumber(bankNumber);
    setNumberError(badNumber ? words.numberInvalid : null);
    setRefused(null);
    setProblem(null);
    if (badNumber || Object.keys(wrong).length) return;
    working.current = true;
    setBusy(true);
    let complete = true;
    try {
      for (const row of rows) {
        let id = row.id;
        if (!id && row.kind) {
          const result = await addWallet({ name: row.name, provider: row.kind, currency: row.currency, ...(row.kind === "bank" && bankNumber.trim() ? { number: bankNumber } : {}) });
          if (!result.ok || !("id" in result) || !result.id) {
            complete = false;
            const message = ("message" in result && result.message) || w.addFailed;
            // The plan is full: every other new wallet would be refused too.
            if ("planLimit" in result && result.planLimit) { setRefused(message); break; }
            setErrors((now) => ({ ...now, [row.key]: message }));
            continue;
          }
          id = result.id;
          const key = row.key, newId = id;
          setMade((now) => ({ ...now, [key]: newId }));
        }
        const amountMinor = typed[row.key];
        if (!id || amountMinor === null || saved[row.key]) continue;
        const result = await recordBalance({ accountId: id, amountMinor });
        if (result.ok) setSaved((now) => ({ ...now, [row.key]: true }));
        else { complete = false; setErrors((now) => ({ ...now, [row.key]: result.message })); }
      }
      if (complete) onDone();
    } catch {
      setProblem(w.saveFailed);
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  return (
    <View style={styles.page}>
      <View style={styles.group}>
        <Text variant="label" color="textSecondary">{w.whichWallets}</Text>
        <View style={styles.kinds} accessibilityLabel={w.kindOfWallet}>
          {SETUP_KINDS.map((kind) => <Chip key={kind} label={w.kinds[kind]} selected={picked.includes(kind)} onPress={() => { if (!busy) toggle(kind); }} />)}
        </View>
        <Text variant="caption" color="textMuted">{overFree ? (room > 0 ? w.freeKeepsFirst(nameOf(picked[0])) : w.freeKeepsOne) : w.pickAll}</Text>
      </View>

      {rows.map((row) => {
        const code = balanceCheckCode(row.provider);
        const done = !!saved[row.key];
        return (
          <Card key={row.key} style={styles.card}>
            <View style={styles.head}>
              <WalletLogo provider={row.provider} name={row.name} size={36} />
              <Text variant="bodyStrong" style={styles.name}>{row.name}</Text>
              {row.id && row.kind ? <Text variant="caption" color="moneyPositive">{w.added}</Text> : null}
            </View>
            {row.kind === "bank" && !row.id ? (
              <>
                <BankPicker name={bankName} onPick={setBankName} />
                <TextField label={w.bankName} value={bankName} onChangeText={setBankName} maxLength={120} placeholder={w.kinds.bank} />
                <TextField label={words.number} value={bankNumber} onChangeText={(text) => { setBankNumber(text); setNumberError(null); }} keyboardType="numbers-and-punctuation" autoCapitalize="none" autoCorrect={false} autoComplete="off" maxLength={64} placeholder={words.numberPlaceholder} help={words.numberHelp} error={numberError ?? undefined} />
              </>
            ) : null}
            <TextField
              label={w.fieldFor(row.name, row.currency)}
              value={amounts[row.key] ?? ""}
              onChangeText={(text) => type(row.key, text)}
              editable={!busy && !done}
              keyboardType={row.currency === "RWF" ? "number-pad" : "decimal-pad"}
              autoComplete="off"
              placeholder={row.currency === "RWF" ? w.placeholderWhole : w.placeholderCents}
              error={errors[row.key] || undefined}
              help={amountReading(amounts[row.key] ?? "", row.currency) ?? w.blankOk}
            />
            {code && !done ? <Button label={w.checkWith(code)} variant="ghost" size="sm" onPress={() => void dial(code)} accessibilityHint={w.dialHint} /> : null}
          </Card>
        );
      })}

      {refused ? (
        <Card style={styles.card}>
          <Text color="attention" accessibilityRole="alert">{refused}</Text>
          {onSeePlans ? <Button label={w.seePlans} fullWidth onPress={onSeePlans} /> : null}
          {kept ? <Button label={w.keepGoing} variant={onSeePlans ? "secondary" : "primary"} fullWidth loading={finishing} onPress={onDone} /> : null}
        </Card>
      ) : null}
      {problem ? <Text color="danger" accessibilityRole="alert">{problem}</Text> : null}
      {refused ? null : <Button label={rows.length > 1 ? w.saveAll : w.saveOne} fullWidth loading={busy || finishing} disabled={!rows.length} onPress={() => void save()} />}
      {refused && kept ? null : <Button label={skipLabel} variant="ghost" fullWidth disabled={busy || finishing} onPress={onSkip} />}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { gap: space[4] },
  group: { gap: space[2] },
  kinds: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  card: { gap: space[3] },
  head: { flexDirection: "row", alignItems: "center", gap: space[3] },
  name: { flex: 1 },
});
