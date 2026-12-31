import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { KeyboardAvoidingView, ScrollView, StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { createPayIntent } from "@/api/mobile-api";
import { Button, Screen, ScreenHeader, SegmentedControl, Text, TextField, EmptyState } from "@/components/ds";
import { AccountPicker } from "@/features/pay/AccountPicker";
import { ContactPickButton } from "@/features/pay/ContactControls";
import { handOffPayment } from "@/features/pay/hand-off";
import { useFinishAtHome } from "@/features/pay/payment-update";
import { createKeyTracker } from "@/features/pay/key";
import { loadPayableAccounts } from "@/features/pay/payment-accounts";
import { pickPhoneContact } from "@/features/pay/phone-contacts";
import { formatLocalMsisdn, normalizeRwandaMsisdn } from "@/features/pay/target";
import { fetchPhones } from "@/features/phone/api";
import { useQuery } from "@/hooks/useQuery";
import { useMessages } from "@/i18n";
import { readWholeRwf } from "@/lib/amount-input";
import { formatRwf } from "@/lib/money";
import { PayServiceForm } from "@/features/utilities/PayServiceForm";
import { space } from "@/theme/tokens";
import { keyboardBehavior } from "@/lib/keyboard";

import { isUtilityService } from "../../../../web/shared/utility-services";

// Airtime, and the utilities paid with an ID number (PayServiceForm). For airtime
// the server picks the code (own number or someone else's) from what is sent
// here; this screen only says what is being bought, then opens the dialer with
// the code the server built, as the Pay screen does.
export default function PayUtility() {
  const { type, provider, name } = useLocalSearchParams<{ type?: string; provider?: string; name?: string }>();
  const words = useMessages().utility;
  // Electricity has one company, so a plain "Buy electricity" needn't name it.
  const company = provider ?? (type === "buy_electricity" ? "reg" : undefined);
  if (isUtilityService(type) && company) return <PayServiceForm key={`${type}:${company}`} service={type} provider={company} name={name} />;
  if (type !== "buy_airtime") {
    return (
      <Screen>
        <EmptyState title={words.nothingTitle} description={words.nothingSub} />
      </Screen>
    );
  }
  return <AirtimeForm />;
}

function AirtimeForm() {
  const words = useMessages().utility;

  // Published for MTN only: the same accounts a merchant payment can use.
  const load = useCallback(() => loadPayableAccounts("pay_merchant"), []);
  const { data: accounts, error } = useQuery(load);
  const loadPrimary = useCallback(async () => {
    const res = await fetchPhones();
    if (res.kind === "error") throw new Error("primary_lookup_failed");
    const number = res.kind === "ok" ? res.phones.find((p) => p.isPrimary)?.msisdn : undefined;
    // Only an MTN number can be the SIM that dials.
    return number && /^2507[89]/.test(number) ? number : null;
  }, []);
  const { data: primary, error: primaryError, refresh: refreshPrimary } = useQuery(loadPrimary);

  const [accountId, setAccountId] = useState<string | null>(null);
  const [amountText, setAmountText] = useState("");
  const [who, setWho] = useState<"mine" | "other">("mine");
  const [receiver, setReceiver] = useState("");
  const [name, setName] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const finishAtHome = useFinishAtHome();
  const inFlight = useRef(false);
  const [tracker] = useState(createKeyTracker);

  const chosenId = accounts?.find((a) => a.id === accountId)?.id ?? accounts?.[0]?.id ?? null;

  async function submit() {
    if (inFlight.current) return;
    setMessage(null);
    let msisdn: string | undefined;
    if (who === "other") {
      const typed = normalizeRwandaMsisdn(receiver);
      if (!typed) return setMessage(words.badNumber);
      msisdn = typed;
    }
    const amount = readWholeRwf(amountText);
    if (amount === null) return setMessage(words.badAmount);
    if (!chosenId) return setMessage(words.chooseAccount);

    inFlight.current = true;
    setSubmitting(true);
    try {
      const result = await createPayIntent({
        paymentType: "buy_airtime",
        amountMinor: amount,
        idempotencyKey: tracker.keyFor(["buy_airtime", msisdn, chosenId, amount].join("|")),
        recipientName: who === "other" ? name.trim() || undefined : undefined,
        recipientMsisdn: msisdn,
        sourceAccountId: chosenId,
      });
      if (!result.ok) return setMessage(result.message);
      const handOff = await handOffPayment(result.intent);
      if (handOff === "opened") return finishAtHome(result.intent.id);
      router.replace({
        pathname: "/pay/[id]",
        params: { id: result.intent.id, ...(handOff === "unrecorded" ? { dialed: "1" } : {}) },
      });
    } catch {
      setMessage(words.failed);
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  const amount = readWholeRwf(amountText) ?? 0;
  return (
    <SafeAreaView style={styles.safe} edges={["left", "right", "bottom"]}>
      <ScreenHeader title={words.airtimeTitle} />
      <KeyboardAvoidingView style={styles.safe} behavior={keyboardBehavior} keyboardVerticalOffset={96}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" contentInsetAdjustmentBehavior="automatic">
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

          <TextField label={words.amount} value={amountText} onChangeText={(t) => { setAmountText(/^\d*$/.test(t) ? t.slice(0, 9) : t.slice(0, 16)); setMessage(null); }} keyboardType="number-pad" prominent editable={!submitting} />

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

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: space[4], gap: space[3] },
});
