import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Switch, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { createPayIntent } from "@/api/mobile-api";
import { Button, Chip, Screen, ScreenHeader, SegmentedControl, Text, TextField, EmptyState } from "@/components/ds";
import { AccountPicker } from "@/features/pay/AccountPicker";
import { ContactPickButton } from "@/features/pay/ContactControls";
import { handOffPayment } from "@/features/pay/hand-off";
import { createKeyTracker } from "@/features/pay/key";
import { fetchMeters, saveMeter, type Meter } from "@/features/pay/meters";
import { loadPayableAccounts } from "@/features/pay/payment-accounts";
import { pickPhoneContact } from "@/features/pay/phone-contacts";
import { formatLocalMsisdn, normalizeRwandaMsisdn } from "@/features/pay/target";
import { fetchPhones } from "@/features/phone/api";
import { useQuery } from "@/hooks/useQuery";
import { useMessages } from "@/i18n";
import { formatRwf } from "@/lib/money";
import { space } from "@/theme/tokens";

const METER = /^\d{6,20}$/;

// Airtime and electricity. The server picks the code (own number, someone else's,
// or the meter) from what is sent here; this screen only says what is being bought,
// then opens the dialer with the code the server built, as the Pay screen does.
export default function PayUtility() {
  const { type } = useLocalSearchParams<{ type?: string }>();
  const words = useMessages().utility;
  if (type !== "buy_airtime" && type !== "buy_electricity") {
    return (
      <Screen>
        <EmptyState title={words.nothingTitle} description={words.nothingSub} />
      </Screen>
    );
  }
  return <UtilityForm kind={type} />;
}

function UtilityForm({ kind }: { kind: "buy_airtime" | "buy_electricity" }) {
  const words = useMessages().utility;
  const airtime = kind === "buy_airtime";

  // Both codes are published for MTN only: the same accounts a merchant payment can use.
  const load = useCallback(() => loadPayableAccounts("pay_merchant"), []);
  const { data: accounts, error } = useQuery(load);
  const loadPrimary = useCallback(async () => {
    if (!airtime) return null;
    const res = await fetchPhones();
    if (res.kind === "error") throw new Error("primary_lookup_failed");
    const number = res.kind === "ok" ? res.phones.find((p) => p.isPrimary)?.msisdn : undefined;
    // Only an MTN number can be the SIM that dials.
    return number && /^2507[89]/.test(number) ? number : null;
  }, [airtime]);
  const { data: primary, error: primaryError, refresh: refreshPrimary } = useQuery(loadPrimary);
  const loadMeters = useCallback(() => (airtime ? Promise.resolve([] as Meter[]) : fetchMeters().catch(() => [] as Meter[])), [airtime]);
  const { data: meters } = useQuery(loadMeters);

  const [accountId, setAccountId] = useState<string | null>(null);
  const [amountText, setAmountText] = useState("");
  const [who, setWho] = useState<"mine" | "other">("mine");
  const [receiver, setReceiver] = useState("");
  const [name, setName] = useState("");
  /** A saved meter's id, or "new". Unset = the main one. */
  const [meterChoice, setMeterChoice] = useState<string | null>(null);
  const [newMeter, setNewMeter] = useState("");
  const [meterName, setMeterName] = useState("");
  const [remember, setRemember] = useState(true);
  const [makeMain, setMakeMain] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const inFlight = useRef(false);
  const [tracker] = useState(createKeyTracker);

  const chosenId = accounts?.find((a) => a.id === accountId)?.id ?? accounts?.[0]?.id ?? null;
  const saved = meters ?? [];
  const selected = meterChoice === "new" ? null : (saved.find((m) => m.id === meterChoice) ?? saved[0] ?? null);
  const meter = selected ? selected.meter : newMeter.replace(/\s/g, "");

  async function submit() {
    if (inFlight.current) return;
    setMessage(null);
    let msisdn: string | undefined;
    if (airtime) {
      if (who === "other") {
        const typed = normalizeRwandaMsisdn(receiver);
        if (!typed) return setMessage(words.badNumber);
        msisdn = typed;
      } else {
        msisdn = undefined;
      }
    } else if (!METER.test(meter)) {
      return setMessage(words.badMeter);
    }
    const digits = amountText.replace(/[,\s]/g, "");
    const amount = /^\d{1,9}$/.test(digits) ? Number(digits) : 0;
    if (amount <= 0) return setMessage(words.badAmount);
    if (!chosenId) return setMessage(words.chooseAccount);

    inFlight.current = true;
    setSubmitting(true);
    try {
      // Best effort: a meter that can't be saved never stops the purchase.
      let meterSaved = true;
      if (!airtime && (selected ? makeMain && !selected.isDefault : remember)) {
        meterSaved = await saveMeter({
          meterNumber: meter,
          name: selected ? selected.name : meterName.trim() || undefined,
          makeDefault: makeMain,
        }).catch(() => false);
      }
      const recipientName = airtime
        ? (who === "other" ? name.trim() || undefined : undefined)
        : (selected ? selected.name : meterName.trim()) || undefined;
      const result = await createPayIntent({
        paymentType: kind,
        amountMinor: amount,
        idempotencyKey: tracker.keyFor([kind, msisdn ?? meter, chosenId, amount].join("|")),
        recipientName,
        recipientMsisdn: msisdn,
        meterNumber: airtime ? undefined : meter,
        sourceAccountId: chosenId,
      });
      if (!result.ok) return setMessage(result.message);
      const unrecorded = await handOffPayment(result.intent);
      router.replace({
        pathname: "/pay/[id]",
        params: { id: result.intent.id, ...(unrecorded ? { dialed: "1" } : {}), ...(meterSaved ? {} : { meterNote: words.meterNotSaved }) },
      });
    } catch {
      setMessage(words.failed);
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  const amount = Number(amountText.replace(/[,\s]/g, ""));
  return (
    <SafeAreaView style={styles.safe} edges={["left", "right", "bottom"]}>
      <ScreenHeader title={airtime ? words.airtimeTitle : words.electricityTitle} />
      <KeyboardAvoidingView style={styles.safe} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={96}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" contentInsetAdjustmentBehavior="automatic">
          {airtime ? (
            <>
              <SegmentedControl label={words.whoLabel} value={who} onChange={(v) => { setWho(v); setMessage(null); }} disabled={submitting} options={[{ value: "mine", label: words.mine }, { value: "other", label: words.other }]} />
              {who === "mine" ? (
                <Text color="textSecondary">{words.toThisPhone}</Text>
              ) : (
                <>
                  {primaryError ? <Button variant="ghost" label={words.retryPrimary} onPress={refreshPrimary} /> : null}
                  {primary ? <Button variant="ghost" label={words.toPrimary(formatLocalMsisdn(primary))} onPress={() => setReceiver(formatLocalMsisdn(primary))} /> : null}
                  <TextField
                    label={words.receiverNumber}
                    value={receiver}
                    onChangeText={setReceiver}
                    keyboardType="phone-pad"
                    editable={!submitting}
                    maxLength={24}
                    trailing={<ContactPickButton small disabled={submitting} pick={() => pickPhoneContact()} onPicked={(c) => { setReceiver(c.number); if (c.name) setName(c.name); setMessage(null); }} onProblem={setMessage} />}
                  />
                  <TextField label={words.receiverName} value={name} onChangeText={setName} editable={!submitting} maxLength={80} />
                </>
              )}
            </>
          ) : (
            <>
              {saved.length > 0 ? (
                <View style={styles.chips} accessibilityLabel={words.meterLabel}>
                  {saved.map((m) => (
                    <Chip key={m.id} label={`${m.name}${m.isDefault ? ` · ${words.mainMeter}` : ""}`} selected={selected?.id === m.id} onPress={() => { setMeterChoice(m.id); setMakeMain(false); setMessage(null); }} />
                  ))}
                  <Chip label={words.newMeter} selected={!selected} onPress={() => { setMeterChoice("new"); setMakeMain(false); setMessage(null); }} />
                </View>
              ) : null}
              {selected ? (
                <>
                  <Text color="textSecondary">{`${words.meterNumber}: ${selected.meter}`}</Text>
                  {!selected.isDefault ? <Toggle label={words.makeMain} value={makeMain} onChange={setMakeMain} /> : null}
                </>
              ) : (
                <>
                  <TextField label={words.meterNumber} value={newMeter} onChangeText={setNewMeter} keyboardType="number-pad" editable={!submitting} maxLength={24} />
                  <Toggle label={words.remember} value={remember} onChange={setRemember} />
                  {remember ? (
                    <>
                      <TextField label={words.meterName} value={meterName} onChangeText={setMeterName} editable={!submitting} maxLength={80} />
                      <Toggle label={words.makeMain} value={makeMain} onChange={setMakeMain} />
                    </>
                  ) : null}
                </>
              )}
            </>
          )}

          <TextField label={words.amount} value={amountText} onChangeText={(t) => { setAmountText(t.replace(/\D/g, "").slice(0, 9)); setMessage(null); }} keyboardType="number-pad" prominent editable={!submitting} />

          {!accounts && !error ? <Text variant="caption" color="textMuted">{words.loadingAccounts}</Text> : null}
          {error ? <Text color="attention" accessibilityRole="alert">{words.accountsFailed}</Text> : null}
          {accounts && accounts.length === 0 ? <Text color="attention">{words.noAccount}</Text> : null}
          {accounts && accounts.length > 0 ? <AccountPicker accounts={accounts} selectedId={chosenId} disabled={submitting} onSelect={(id) => { setAccountId(id); setMessage(null); }} /> : null}

          {message ? <Text color="attention" accessibilityRole="alert">{message}</Text> : null}
          <Button label={amount > 0 ? `${words.pay} ${formatRwf(amount)}` : words.pay} fullWidth loading={submitting} disabled={!chosenId} onPress={() => void submit()} />
          <Text variant="caption" color="textMuted">{words.payNote}</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (value: boolean) => void }) {
  return (
    <View style={styles.toggle}>
      <Text style={styles.toggleLabel}>{label}</Text>
      <Switch accessibilityLabel={label} value={value} onValueChange={onChange} />
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: space[4], gap: space[3] },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  toggle: { flexDirection: "row", alignItems: "center", gap: space[3], minHeight: 44 },
  toggleLabel: { flex: 1 },
});
