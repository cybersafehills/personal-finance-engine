import Feather from "@expo/vector-icons/Feather";
import { router } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Alert, KeyboardAvoidingView, Pressable, ScrollView, Share, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { createPayIntent, fetchPayConfig } from "@/api/mobile-api";
import { ProviderLogo } from "@/components/brand/ProviderLogo";
import { Button, Card, Chip, ScreenHeader, Text, TextField } from "@/components/ds";
import { AccountPicker } from "@/features/pay/AccountPicker";
import { getPayConfigCache, getPayConfigForDisplay } from "@/features/pay/config-cache";
import { handOffPayment } from "@/features/pay/hand-off";
import { useFinishAtHome } from "@/features/pay/payment-update";
import { createKeyTracker } from "@/features/pay/key";
import { loadPayableAccounts } from "@/features/pay/payment-accounts";
import { accountNetwork } from "@/features/pay/target";
import { openDialer } from "@/features/ussd/dial";
import { useQuery } from "@/hooks/useQuery";
import { notifyDataChanged } from "@/offline/runtime";
import { useMessages } from "@/i18n";
import { formatRwf } from "@/lib/money";
import { readWholeRwf } from "@/lib/amount-input";
import { space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { keyboardBehavior } from "@/lib/keyboard";

import { providerLogo } from "../../../../web/shared/institutions";
import { matchUtilityCode, payableNetworks, utilitySlots, type UtilityService } from "../../../../web/shared/utility-services";
import { addUtilityId, editUtilityId, loadUtilityCodes, loadUtilityIds, makeMainMeter, removeUtilityId, setUsualAmount, type SaveResult } from "./api";
import { buildUtilityCode, idsFor, readId, slotTitle, usualAmountChange, type SavedId } from "./model";

/**
 * One utility: its saved ID numbers, and paying with one of them. The published
 * code for the paying account's network is found, the number and amount are put
 * in it, and Pay opens the dialer; the person only types their PIN, on their
 * phone's own screen. With no code the numbers can still be saved, and paying
 * starts working once one is published.
 */
export function PayServiceForm({ service, provider, name: companyName }: { service: UtilityService; provider: string; /** What to call the company when its code is gone. */ name?: string }) {
  const words = useMessages().utility;
  const t = words.services;
  const { data: codes, error: codesError, refresh: refreshCodes } = useQuery(useCallback(() => loadUtilityCodes(), []));
  const { data: firstIds, error: idsError, refresh: refreshIds } = useQuery(useCallback(() => loadUtilityIds(), []));
  const { data: accounts, error: accountsError, refresh: refreshAccounts } = useQuery(useCallback(() => loadPayableAccounts("pay_person"), []));

  /** The list as it is after a change made here. */
  const [changedIds, setChangedIds] = useState<SavedId[] | null>(null);
  const allIds = changedIds ?? firstIds;
  /** A saved number's id, or "new". Unset = the first one. */
  const [choice, setChoice] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [number, setNumber] = useState("");
  const [name, setName] = useState("");
  /** null = untouched: the usual amount is filled in. */
  const [typedAmount, setTypedAmount] = useState<string | null>(null);
  const [ticked, setTicked] = useState<boolean | null>(null);
  const [accountId, setAccountId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; good?: boolean } | null>(null);
  const [undialled, setUndialled] = useState<string | null>(null);
  const [busy, setBusy] = useState<"save" | "pay" | null>(null);
  const inFlight = useRef(false);
  const [tracker] = useState(createKeyTracker);
  const finishAtHome = useFinishAtHome();

  const slot = utilitySlots(codes ?? []).find((s) => s.service === service && s.provider === provider)
    ?? { service, provider, name: companyName ?? provider, idLabel: "account" as const };
  const ids = idsFor(slot, allIds ?? []);
  const selected = (choice === null ? ids[0] : ids.find((i) => i.id === choice)) ?? null;
  const typing = !selected || editing;
  const idNumber = typing ? readId(slot, number) : selected.number;

  const networks = codes ? payableNetworks(codes, slot) : [];
  const account = accounts?.find((a) => a.id === accountId)
    // The first account this can be paid from, else the first one.
    ?? accounts?.find((a) => { const n = accountNetwork(a.provider); return n !== null && networks.includes(n); })
    ?? accounts?.[0] ?? null;
  const network = accountNetwork(account?.provider);
  const match = matchUtilityCode(codes ?? [], { service, provider, network });
  const found = match.kind === "found" ? match : null;

  const usual = selected?.usualAmount ?? null;
  const amountText = typedAmount ?? (usual !== null ? String(usual) : "");
  const amount = readWholeRwf(amountText) ?? 0;
  const always = ticked ?? (usual !== null && amount === usual);
  const finished = found && idNumber && !editing && (!found.use.amountKey || amount > 0) ? buildUtilityCode(found.code, found.use, idNumber, amount) : null;

  const say = (text: string, good = false) => setMessage({ text, good });
  const clear = () => { setMessage(null); setUndialled(null); };

  function choose(id: string | null) {
    clear();
    setChoice(id);
    setEditing(false);
    setNumber("");
    setName("");
    setTypedAmount(null);
    setTicked(null);
  }

  async function reload() {
    try {
      setChangedIds(await loadUtilityIds());
      // The Utilities list and the ways in to it depend on what is saved.
      notifyDataChanged();
    } catch {
      refreshIds();
    }
  }

  const nameOr = (id: string) => name.trim() || `${slot.name} ${id.slice(-4)}`;
  const refused = (result: SaveResult) => (result.ok ? "" : result.reason === "duplicate" ? t.duplicate : t.saveFailed);

  /** Runs one thing at a time, whatever is tapped. */
  async function only(kind: "save" | "pay", work: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(kind);
    clear();
    try {
      await work();
    } catch {
      say(kind === "pay" ? words.failed : t.saveFailed);
    } finally {
      inFlight.current = false;
      setBusy(null);
    }
  }

  const save = () => only("save", async () => {
    if (!idNumber) return say(t.badId[slot.idLabel]);
    const already = ids.find((i) => i.number === idNumber && i.id !== (editing ? selected?.id : null));
    if (already) return editing ? say(t.duplicate) : choose(already.id);
    const result = editing && selected ? await editUtilityId(selected.id, idNumber, nameOr(idNumber)) : await addUtilityId(slot, idNumber, nameOr(idNumber));
    if (!result.ok) return say(refused(result));
    await reload();
    choose(result.id);
    say(t.saved, true);
  });

  function remove() {
    if (!selected) return;
    const id = selected.id;
    Alert.alert(t.removeTitle(selected.name), t.removeBody, [
      { text: t.cancel, style: "cancel" },
      { text: t.remove, style: "destructive", onPress: () => void only("save", async () => {
        if (!(await removeUtilityId(id))) return say(t.saveFailed);
        await reload();
        choose(null);
      }) },
    ]);
  }

  const pay = () => only("pay", async () => {
    if (!idNumber) return say(t.badId[slot.idLabel]);
    if (!account || !found) return;
    const amountKey = found.use.amountKey;
    if (amountKey && amount <= 0) return say(words.badAmount);

    // The code may have been changed or withdrawn since this page opened.
    const fresh = matchUtilityCode(await loadUtilityCodes(), { service, provider, network });
    if (fresh.kind !== "found" || fresh.code.id !== found.code.id || fresh.code.ussd_template !== found.code.ussd_template) {
      refreshCodes();
      return say(t.codeChanged);
    }
    const filled = buildUtilityCode(fresh.code, fresh.use, idNumber, amount);
    if (!filled.ok) return say(filled.error);

    // Saving never stops the payment: a number or amount that can't be kept is only mentioned.
    let target = selected?.id ?? ids.find((i) => i.number === idNumber)?.id ?? null;
    let kept = true;
    if (!target) {
      const added = await addUtilityId(slot, idNumber, nameOr(idNumber));
      if (added.ok) target = added.id;
      else kept = false;
    }
    const remember = amountKey ? usualAmountChange(ticked, amount, usual) : undefined;
    if (target && remember !== undefined && !(await setUsualAmount(target, remember)).ok) kept = false;
    await reload();
    if (target) setChoice(target);
    const note = kept ? null : t.notKept;

    // With an amount the server prepares and follows the payment, as for any
    // other. It must build the very code shown here. An older server can't, and
    // without an amount there is nothing to record: the dialer opens directly.
    const config = getPayConfigCache() ?? (await fetchPayConfig());
    if (amountKey && "servicePayments" in config && config.servicePayments === true) {
      const electricity = service === "buy_electricity";
      const result = await createPayIntent({
        paymentType: electricity ? "buy_electricity" : "pay_bill",
        amountMinor: amount,
        idempotencyKey: tracker.keyFor([service, provider, idNumber, account.id, amount, fresh.code.id].join("|")),
        recipientName: selected?.name ?? nameOr(idNumber),
        ...(electricity ? { meterNumber: idNumber } : { billingReference: idNumber }),
        utilityService: { service, provider, codeId: fresh.code.id },
        sourceAccountId: account.id,
      });
      if (!result.ok) return say(result.message);
      if (!result.intent.instruction?.ok || result.intent.instruction.display !== filled.display) return say(t.codeChanged);
      const handOff = await handOffPayment(result.intent);
      if (handOff === "opened" && !note) return finishAtHome(result.intent.id);
      router.replace({ pathname: "/pay/[id]", params: { id: result.intent.id, ...(handOff === "unrecorded" ? { dialed: "1" } : {}), ...(note ? { meterNote: note } : {}) } });
      return;
    }
    if (await openDialer(filled.dial, fresh.code.id)) {
      // Home says what happens next, unless this page has something of its own to say.
      if (note) say([t.dialled, note].join(" "), kept);
      else finishAtHome(null);
    }
    else {
      setUndialled(filled.display);
      say(t.dialFailed);
    }
  });

  const label = t.idLabels[slot.idLabel];
  const locked = busy !== null;
  return (
    <SafeAreaView style={styles.safe} edges={["left", "right", "bottom"]}>
      <ScreenHeader title={slotTitle(slot, t)} />
      <KeyboardAvoidingView style={styles.safe} behavior={keyboardBehavior} keyboardVerticalOffset={96}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" contentInsetAdjustmentBehavior="automatic">
          <View style={styles.row}>
            <ProviderLogo logo={providerLogo(slot.provider)} name={slot.name} size={44} />
            <View style={styles.grow}>
              <Text variant="heading">{slot.name}</Text>
              <Text variant="label" color="textSecondary">{t.sections[service]}</Text>
            </View>
          </View>

          {idsError ? <Retry text={t.numbersFailed} label={t.tryAgain} onPress={refreshIds} /> : null}
          {ids.length > 0 ? (
            <View style={styles.chips}>
              {ids.map((i) => (
                <Chip key={i.id} label={i.isMain && ids.length > 1 ? `${i.name} · ${words.mainMeter}` : i.name} selected={selected?.id === i.id} onPress={() => choose(i.id)} />
              ))}
              <Chip label={t.addNumber} selected={!selected} onPress={() => choose("new")} />
            </View>
          ) : null}

          {typing ? (
            <>
              <TextField
                label={label}
                value={number}
                onChangeText={(v) => { setNumber(v); clear(); }}
                keyboardType={slot.idLabel === "phone" ? "phone-pad" : service === "buy_electricity" ? "number-pad" : "default"}
                autoCapitalize="characters"
                autoCorrect={false}
                editable={!locked}
                maxLength={48}
              />
              <TextField label={t.nameLabel} value={name} onChangeText={setName} editable={!locked} maxLength={80} />
              <Button label={editing ? t.saveChanges : t.saveNumber} variant="secondary" loading={busy === "save"} disabled={locked || !number.trim()} onPress={() => void save()} />
              {editing ? <Button label={t.cancel} variant="ghost" onPress={() => choose(selected!.id)} /> : null}
            </>
          ) : (
            <Card style={{ gap: space[2] }}>
              <Text variant="label" color="textSecondary">{label}</Text>
              <Text variant="heading" tabular selectable>{selected.number}</Text>
              <View style={styles.chips}>
                <Button size="sm" label={t.edit} variant="secondary" disabled={locked} onPress={() => { clear(); setEditing(true); setNumber(selected.number); setName(selected.name); }} />
                <Button size="sm" label={t.remove} variant="ghost" disabled={locked} onPress={remove} />
                {service === "buy_electricity" && !selected.isMain ? (
                  <Button size="sm" label={words.makeMain} variant="ghost" disabled={locked} onPress={() => void only("save", async () => {
                    if (!(await makeMainMeter(selected.number))) return say(t.saveFailed);
                    setChoice(selected.id);
                    await reload();
                  })} />
                ) : null}
              </View>
            </Card>
          )}

          {editing ? null : codesError && !codes ? (
            <Retry text={t.checkFailed} label={t.tryAgain} onPress={refreshCodes} />
          ) : !codes ? (
            <Text variant="caption" color="textMuted">{t.checking}</Text>
          ) : networks.length === 0 ? (
            <Card style={{ gap: space[2] }}>
              <Text variant="bodyStrong">{t.notYetTitle}</Text>
              <Text color="textSecondary">{t.notYetBody(slot.name)}</Text>
              {getPayConfigForDisplay()?.ussdDirectory ? <Button label={t.seeCodes} variant="secondary" onPress={() => router.push({ pathname: "/ussd", params: { category: "utilities", title: t.sections.buy_electricity } })} /> : null}
            </Card>
          ) : (
            <>
              {accountsError && !accounts ? <Retry text={t.accountsFailed} label={t.tryAgain} onPress={refreshAccounts} /> : null}
              {!accounts && !accountsError ? <Text variant="caption" color="textMuted">{words.loadingAccounts}</Text> : null}
              {accounts?.length === 0 ? <Text color="attention">{t.noAccount(networks.map((n) => t.networks[n]).join(t.or))}</Text> : null}
              {account && accounts ? <AccountPicker accounts={accounts} selectedId={account.id} disabled={locked} onSelect={(id) => { setAccountId(id); clear(); }} /> : null}
              {account && !found ? <Text color="attention">{t.otherNetwork(networks.map((n) => t.networks[n]).join(t.or))}</Text> : null}
              {found ? (
                <>
                  {found.use.amountKey ? (
                    <>
                      <TextField label={words.amount} value={amountText} onChangeText={(v) => { setTypedAmount(/^\d*$/.test(v) ? v.slice(0, 9) : v.slice(0, 16)); clear(); }} keyboardType="number-pad" prominent editable={!locked} />
                      <Tick label={t.always} checked={always} disabled={locked} onPress={() => setTicked(!always)} />
                    </>
                  ) : (
                    <Text color="textSecondary">{t.networkAsks}</Text>
                  )}
                  {finished ? finished.ok ? (
                    <Card style={{ gap: space[1] }}>
                      <Text variant="label" color="textSecondary">{t.codeLabel}</Text>
                      <Text variant="heading" tabular selectable>{finished.display}</Text>
                    </Card>
                  ) : (
                    <Text color="attention">{finished.error}</Text>
                  ) : null}
                  {found.code.caution_text ? <Text variant="caption" color="textMuted">{found.code.caution_text}</Text> : null}
                  <Button label={found.use.amountKey && amount > 0 ? `${words.pay} ${formatRwf(amount)}` : words.pay} fullWidth loading={busy === "pay"} disabled={locked} onPress={() => void pay()} />
                  {typing ? <Text variant="caption" color="textMuted">{t.savedWhenPaid}</Text> : null}
                  <Text variant="caption" color="textMuted">{words.payNote}</Text>
                </>
              ) : null}
            </>
          )}

          {message ? <Text color={message.good ? "textPrimary" : "attention"} accessibilityRole="alert">{message.text}</Text> : null}
          {undialled ? <Button label={t.shareCode} variant="secondary" onPress={() => void Share.share({ message: undialled }).catch(() => undefined)} /> : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Retry({ text, label, onPress }: { text: string; label: string; onPress: () => void }) {
  return (
    <View style={{ gap: space[2] }}>
      <Text color="attention" accessibilityRole="alert">{text}</Text>
      <Button label={label} variant="secondary" onPress={onPress} />
    </View>
  );
}

function Tick({ label, checked, disabled, onPress }: { label: string; checked: boolean; disabled: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable accessibilityRole="checkbox" accessibilityLabel={label} accessibilityState={{ checked, disabled }} disabled={disabled} onPress={onPress} style={styles.tick}>
      <Feather name={checked ? "check-square" : "square"} size={22} color={checked ? colors.accent : colors.textMuted} />
      <Text style={styles.grow}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  grow: { flex: 1 },
  content: { padding: space[4], gap: space[3] },
  row: { flexDirection: "row", alignItems: "center", gap: space[3] },
  chips: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space[2] },
  tick: { flexDirection: "row", alignItems: "center", gap: space[3], minHeight: 44 },
});
