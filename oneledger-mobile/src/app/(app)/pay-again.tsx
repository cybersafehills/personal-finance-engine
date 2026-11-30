import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { View } from "react-native";

import { createPayIntent, fetchSaveOnOffer, startSaveOn } from "@/api/mobile-api";
import { Button, Card, Chip, EmptyState, Screen, ScreenHeader, Text, TextField } from "@/components/ds";
import { getPayConfigCache } from "@/features/pay/config-cache";
import { SaveOnOfferCard } from "@/features/save-on/SaveOnOfferCard";
import type { SaveOnOffer } from "@/features/save-on/types";
import { loadPayAgainOffer } from "@/features/pay/context";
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
// The amount is deliberately not prefilled (paying the same amount again should
// be a decision). Nothing is charged: this creates a draft, and the next screen
// shows the code to dial.
export default function PayAgain() {
  const { txn } = useLocalSearchParams<{ txn?: string }>();
  const load = useCallback(async () => {
    if (!txn) return null;
    const transaction = await getTransactionById(txn);
    return transaction ? loadPayAgainOffer(transaction) : null;
  }, [txn]);
  const { data: offer, loading } = useQuery(load);

  const tracker = useRef(createKeyTracker()).current;
  const inFlight = useRef(false);
  const [amountText, setAmountText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const splitsOn = getPayConfigCache()?.paySplits === true;
  const [overEkash, setOverEkash] = useState(false);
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
          <EmptyState
            title="We can't prepare this payment"
            description="Open the transaction and try again."
          />
        )}
      </Screen>
    );
  }

  const { target, account } = offer;
  const recipientKey = target.type === "pay_person" ? target.msisdn : target.merchantCode;

  async function submit(asSplit = false) {
    if (inFlight.current) return; // a double tap is one request
    setError(null);
    const amount = parseAmountRwf(amountText);
    if (amount === null) {
      setError("Enter an amount greater than zero, in whole RWF.");
      return;
    }
    inFlight.current = true;
    setSubmitting(true);
    try {
      if (splitsOn && !split) {
        const checked = await fetchSaveOnOffer({ paymentType: target.type, amountMinor: amount,
          recipientMsisdn: target.type === "pay_person" ? target.msisdn : undefined,
          sourceAccountId: account?.id, networkSlug: overEkash ? "ekash" : undefined });
        if (!checked.ok || checked.offer) {
          if (checked.ok) setSplit(checked.offer);
          else setError(checked.message);
          return;
        }
      }
      if (split?.kind === "capacity" && !asSplit) {
        return setError("Use the split option above for this amount.");
      }
      // Same request = same id (a retry returns the same draft); an edited amount,
      // recipient or account is a new request and gets a new id.
      const key = tracker.keyFor([target.type, recipientKey, account?.id ?? "", amount, overEkash, asSplit].join("|"));
      const prepare = asSplit ? startSaveOn : createPayIntent;
      const result = await prepare({
        ...(overEkash ? { networkSlug: "ekash" as const } : {}),
        paymentType: target.type,
        amountMinor: amount,
        idempotencyKey: key,
        recipientName: target.name ?? undefined,
        recipientMsisdn: target.type === "pay_person" ? target.msisdn : undefined,
        merchantCode: target.type === "pay_merchant" ? target.merchantCode : undefined,
        sourceAccountId: account?.id,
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
      />

      <Card style={{ gap: space[2] }}>
        <Text variant="caption" color="textMuted">
          Recipient
        </Text>
        <Text variant="heading">
          {target.name ?? (target.type === "pay_person" ? "This number" : "This merchant")}
        </Text>
        {/* The whole number, not a masked one: this is the one place to check it before paying. */}
        <Text variant="label" color="textSecondary" tabular>
          {target.type === "pay_person"
            ? formatLocalMsisdn(target.msisdn)
            : `Merchant code ${target.merchantCode}`}
        </Text>
        {account ? (
          <Text variant="label" color="textMuted">
            Pay from {account.name}
          </Text>
        ) : null}
      </Card>

      <TextField
          prominent
        label="Amount (RWF)"
        value={amountText}
        onChangeText={(t) => { setAmountText(t); setSplit(null); setError(null); }}
        keyboardType="number-pad"
        placeholder="Enter amount"
        returnKeyType="done"
        error={error ?? undefined}
        editable={!submitting}
      />

      {target.type === "pay_person" ? <View style={{ gap: space[2] }}>
        <Chip label="Send over eKash" selected={overEkash} onPress={() => { setOverEkash((v) => !v); setSplit(null); }} />
      </View> : null}
      {split ? <SaveOnOfferCard offer={split} busy={submitting} onAccept={() => void submit(true)} onLearnMore={() => router.push("/save-on")} /> : null}
      <Text variant="caption" color="textMuted">
        {PAY_COPY.feeNotice}
      </Text>

      <View style={{ gap: space[2] }}>
        <Button label={split?.kind === "fee_saving" ? "Send as one transfer" : "Prepare payment"} size="lg" fullWidth loading={submitting} onPress={() => void submit()} />
      </View>
    </Screen>
  );
}
