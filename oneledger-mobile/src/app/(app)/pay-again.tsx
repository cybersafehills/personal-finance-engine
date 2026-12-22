import { router, useLocalSearchParams } from "expo-router";
import { cleanAmountText } from "@/lib/money";
import { useCallback, useRef, useState } from "react";
import { View } from "react-native";

import { createPayIntent, fetchSaveOnOffer, startSaveOn } from "@/api/mobile-api";
import { getPayConfigCache } from "@/features/pay/config-cache";
import { SaveOnOfferCard } from "@/features/save-on/SaveOnOfferCard";
import type { SaveOnOffer } from "@/features/save-on/types";
import { Button, Card, EmptyState, Screen, ScreenHeader, Text, TextField } from "@/components/ds";
import { loadPayAgainOffer } from "@/features/pay/context";
import { Payee, SafetyNote } from "@/features/pay/FlowParts";
import { createKeyTracker } from "@/features/pay/key";
import { PAY_COPY } from "@/features/pay/messages";
import { formatLocalMsisdn } from "@/features/pay/target";
import { getTransactionById } from "@/features/transactions/queries";
import { useQuery } from "@/hooks/useQuery";
import { space } from "@/theme/tokens";
import { useMessages } from "@/i18n/messages";
import { serverText } from "@/features/pay/server-text";

const MAX_RWF = 999_999_999;

/** Whole RWF from what was typed ("5,000" or "5 000"), or null when it isn't a usable amount. */
function parseAmountRwf(text: string): number | null {
  const cleaned = cleanAmountText(text);
  if (!/^\d{1,9}$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return n > 0 && n <= MAX_RWF ? n : null;
}

// Prepare a payment to someone you've paid before. The ONLY thing this screen
// takes from its route is the transaction id: the recipient, name and paying
// account are rebuilt from that transaction (and re-checked) every time, so a
// crafted deep link can never open this form for a recipient of its choosing.
// The amount is not taken from the old transaction (paying the same amount again
// should be a decision); "Pay now" on a recurring payment passes the amount the
// person declared for it, which fills the box and can still be changed. Nothing is charged: this creates a draft, and the next screen
// shows the code to dial.
export default function PayAgain() {
  const m = useMessages().pay;
  const { txn, amount } = useLocalSearchParams<{ txn?: string; amount?: string }>();
  const load = useCallback(async () => {
    if (!txn) return null;
    const transaction = await getTransactionById(txn);
    return transaction ? loadPayAgainOffer(transaction) : null;
  }, [txn]);
  const { data: offer, loading, refreshing, error: loadError, refresh } = useQuery(load);

  const tracker = useRef(createKeyTracker()).current;
  const inFlight = useRef(false);
  // Whole RWF digits only; anything else leaves the box empty.
  const [amountText, setAmountText] = useState(() => (typeof amount === "string" && /^[1-9]\d{0,11}$/.test(amount) ? amount : ""));
  const [submitting, setSubmitting] = useState(false);
  const [split, setSplit] = useState<SaveOnOffer | null>(null);
  const [error, setError] = useState<string | null>(null);


  if (!offer) {
    return (
      <Screen>
        {loading ? (
          <Text variant="label" color="textMuted">
            {m.common.loading}
          </Text>
        ) : loadError ? (
          // Not knowing is not the same as "can't": keep the person here and let them try again.
          <EmptyState
            title={m.again.unreachableTitle}
            description={m.again.unreachableBody}
            action={<Button label={m.common.tryAgain} loading={refreshing} onPress={refresh} />}
          />
        ) : (
          amountText ? (
            // Opened from a recurring payment's "Pay now": keep the amount and let them type who to pay.
            <EmptyState
              title={m.again.recurringTitle}
              description={m.again.recurringBody}
              action={<Button label={m.again.openPayForm} onPress={() => router.replace({ pathname: "/pay-new", params: { type: "pay_person", amount: amountText } })} />}
            />
          ) : (
            <EmptyState
              title={m.again.cannotTitle}
              description={m.again.cannotBody}
            />
          )
        )}
      </Screen>
    );
  }

  const { target, account } = offer;
  const recipientKey = target.type === "pay_person" ? target.msisdn : target.merchantCode;

  // The live server would build the receiver's own network code for these, so they go
  // through the keypad, which builds the eKash code and shows it before dialling.
  const crossNetwork = offer.crossNetwork === true;

  async function submit(asSplit = false) {
    if (inFlight.current) return; // a double tap is one request
    if (crossNetwork && target.type === "pay_person") {
      const typed = cleanAmountText(amountText);
      router.replace({ pathname: "/pay-new", params: { type: "pay_person", to: `0${target.msisdn.slice(3)}`, name: target.name ?? "",
        ...(/^[1-9]\d{0,11}$/.test(typed) ? { amount: typed } : {}) } });
      return;
    }
    setError(null);
    const amount = parseAmountRwf(amountText);
    if (amount === null) {
      setError(m.common.enterWholeAmount);
      return;
    }
    inFlight.current = true;
    setSubmitting(true);
    try {
      const payee = {
        paymentType: target.type,
        amountMinor: amount,
        recipientMsisdn: target.type === "pay_person" ? target.msisdn : undefined,
        sourceAccountId: account?.id,
      };
      // Offer a split first when one exists. A failed check never blocks the payment.
      if (!split && getPayConfigCache()?.paySplits === true) {
        const checked = await fetchSaveOnOffer(payee).catch(() => null);
        if (checked?.ok && checked.offer) {
          setSplit(checked.offer);
          return;
        }
      }
      if (split?.kind === "capacity" && !asSplit) {
        setError(m.again.useSplit);
        return;
      }
      // Same request = same id (a retry returns the same draft); an edited amount,
      // recipient or account is a new request and gets a new id.
      const key = tracker.keyFor([target.type, recipientKey, account?.id ?? "", amount, ...(asSplit ? ["save-on"] : [])].join("|"));
      const result = await (asSplit ? startSaveOn : createPayIntent)({
        ...payee,
        idempotencyKey: key,
        recipientName: target.name ?? undefined,
        merchantCode: target.type === "pay_merchant" ? target.merchantCode : undefined,
      });
      if (!result.ok) {
        setError(serverText(result.message));
        return;
      }
      router.replace({ pathname: "/pay/[id]", params: { id: result.intent.id } });
    } catch {
      setError(m.again.prepareFailed);
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  return (
    <Screen>
      <ScreenHeader
        title={target.type === "pay_person" ? m.again.payPerson : m.again.payBusiness}
        subtitle={PAY_COPY.feeNotice}
      />

      {/* The whole number, not a masked one: this is the one place to check it before paying. */}
      <Card style={{ gap: space[3], paddingVertical: space[4] }}>
        <Payee
          name={target.name ?? (target.type === "pay_person" ? m.again.thisNumber : m.again.thisMerchant)}
          detail={target.type === "pay_person" ? formatLocalMsisdn(target.msisdn) : m.common.merchantNumber(target.merchantCode)}
          merchant={target.type !== "pay_person"}
        />
        {account ? (
          <Text variant="label" color="textMuted">
            {m.common.payFrom(account.name)}
          </Text>
        ) : null}
      </Card>

      <TextField
        label={m.common.amountRwf}
        value={amountText}
        onChangeText={(t) => { setAmountText(t); setSplit(null); setError(null); }}
        keyboardType="number-pad"
        placeholder={m.again.enterAmount}
        returnKeyType="done"
        error={error ?? undefined}
        editable={!submitting}
      />

      {split ? <SaveOnOfferCard offer={split} busy={submitting} onAccept={() => void submit(true)} onLearnMore={() => router.push("/save-on")} /> : null}

      <SafetyNote>{PAY_COPY.handoffNotice}</SafetyNote>

      <View style={{ gap: space[2] }}>
        <Button label={crossNetwork ? m.again.overEkash : split?.kind === "fee_saving" ? m.again.asOne : m.again.prepare} fullWidth loading={submitting} onPress={() => void submit()} />
      </View>
    </Screen>
  );
}
