import { router, useLocalSearchParams } from "expo-router";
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

const MAX_RWF = 999_999_999;

/** Whole RWF from what was typed ("5,000" or "5 000"), or null when it isn't a usable amount. */
function parseAmountRwf(text: string): number | null {
  const cleaned = text.replace(/[,\s]/g, "");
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
  const { txn, amount } = useLocalSearchParams<{ txn?: string; amount?: string }>();
  const load = useCallback(async () => {
    if (!txn) return null;
    const transaction = await getTransactionById(txn);
    return transaction ? loadPayAgainOffer(transaction) : null;
  }, [txn]);
  const { data: offer, loading } = useQuery(load);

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
            Loading…
          </Text>
        ) : (
          amountText ? (
            // Opened from a recurring payment's "Pay now": keep the amount and let them type who to pay.
            <EmptyState
              title="We can't pay the same person again from here"
              description="Enter their number on the pay form. The amount is filled in."
              action={<Button label="Open the pay form" onPress={() => router.replace({ pathname: "/pay-new", params: { type: "pay_person", amount: amountText } })} />}
            />
          ) : (
            <EmptyState
              title="We can't prepare this payment"
              description="Open the transaction and try again."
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
      const typed = amountText.replace(/[,\s]/g, "");
      router.replace({ pathname: "/pay-new", params: { type: "pay_person", to: `0${target.msisdn.slice(3)}`, name: target.name ?? "",
        ...(/^[1-9]\d{0,11}$/.test(typed) ? { amount: typed } : {}) } });
      return;
    }
    setError(null);
    const amount = parseAmountRwf(amountText);
    if (amount === null) {
      setError("Enter an amount greater than zero, in whole RWF.");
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
        setError("Use the split option above for this amount.");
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
        setError(result.message);
        return;
      }
      router.replace({ pathname: "/pay/[id]", params: { id: result.intent.id } });
    } catch {
      setError("Couldn't prepare this payment. Try again.");
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  return (
    <Screen>
      <ScreenHeader
        title={target.type === "pay_person" ? "Pay a person" : "Pay a business"}
        subtitle={PAY_COPY.feeNotice}
      />

      {/* The whole number, not a masked one: this is the one place to check it before paying. */}
      <Card style={{ gap: space[3], paddingVertical: space[4] }}>
        <Payee
          name={target.name ?? (target.type === "pay_person" ? "This number" : "This merchant")}
          detail={target.type === "pay_person" ? formatLocalMsisdn(target.msisdn) : `Merchant code ${target.merchantCode}`}
          merchant={target.type !== "pay_person"}
        />
        {account ? (
          <Text variant="label" color="textMuted">
            Pay from {account.name}
          </Text>
        ) : null}
      </Card>

      <TextField
        label="Amount (RWF)"
        value={amountText}
        onChangeText={(t) => { setAmountText(t); setSplit(null); setError(null); }}
        keyboardType="number-pad"
        placeholder="Enter amount"
        returnKeyType="done"
        error={error ?? undefined}
        editable={!submitting}
      />

      {split ? <SaveOnOfferCard offer={split} busy={submitting} onAccept={() => void submit(true)} onLearnMore={() => router.push("/save-on")} /> : null}

      <SafetyNote>{PAY_COPY.handoffNotice}</SafetyNote>

      <View style={{ gap: space[2] }}>
        <Button label={crossNetwork ? "Continue over eKash" : split?.kind === "fee_saving" ? "Send as one transfer" : "Prepare payment"} fullWidth loading={submitting} onPress={() => void submit()} />
      </View>
    </Screen>
  );
}
