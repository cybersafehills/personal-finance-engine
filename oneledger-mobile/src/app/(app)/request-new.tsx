import * as Crypto from "expo-crypto";
import { router } from "expo-router";
import { useState } from "react";
import { Share } from "react-native";

import { Button, Card, FilterBar, QrCode, Screen, ScreenHeader, SegmentedControl, Text, TextField } from "@/components/ds";
import { FormSection } from "@/features/pay/FlowParts";
import { createRequest } from "@/features/requests/actions";
import {
  CURRENCIES,
  EXPIRY_CHOICES,
  buildCreateBody,
  newIdempotencyKey,
  parseAmount,
  requestAmountText,
  shareMessage,
  validateInput,
  type CreateInput,
  type FieldErrors,
} from "@/features/requests/input";
import { amountKeyboard, amountReading } from "@/lib/amount-input";
import { type SupportedCurrency } from "@/lib/money";
import { space } from "@/theme/tokens";
import { useMessages } from "@/i18n/messages";

// Create a payment request and share its link. The link is created on the
// server and shown ONCE - it can't be shown again, so share it from here (or
// cancel the request and make a new one). OneLedger doesn't collect or verify
// the payment.

type Done = { id: string; url: string | null; message: string };

export default function RequestNew() {
  const m = useMessages().pay;
  // One key per opened form: a double tap or a retry creates ONE request.
  const [key] = useState(() => newIdempotencyKey((n) => Crypto.getRandomBytes(n)));
  const [input, setInput] = useState<CreateInput>({
    amountText: "", currency: "RWF", destinationType: "momo_phone", destination: "", name: "", reference: "", expiresInHours: 168,
  });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Done | null>(null);

  const set = <K extends keyof CreateInput>(k: K, v: CreateInput[K]) => setInput((p) => ({ ...p, [k]: v }));

  async function submit() {
    if (busy) return;
    const e = validateInput(input);
    setErrors(e);
    setFormError(null);
    if (Object.keys(e).length > 0) return;
    const body = buildCreateBody(input, key);
    if (!body) return;
    setBusy(true);
    const res = await createRequest(body);
    setBusy(false);
    if (!res.ok) {
      setFormError(res.message);
      return;
    }
    const minor = input.openAmount ? null : parseAmount(input.amountText, input.currency) ?? BigInt(0);
    setDone({
      id: res.id,
      url: res.url,
      message: res.url ? shareMessage({ amountText: requestAmountText(minor, input.currency), name: input.name.trim(), url: res.url }) : "",
    });
  }

  if (done) {
    return (
      <Screen>
        <ScreenHeader title={done.url ? m.requests.linkReady : m.requests.alreadyCreated} />
        {done.url ? (
          <>
            <Card style={{ gap: space[2] }}>
              <Text variant="label" color="attention">
                {m.requests.onlyOnce}
              </Text>
              <Text variant="label" selectable>
                {done.url}
              </Text>
            </Card>
            <QrCode value={done.url} label={m.requests.qrLabel} />
            <Button
              label={m.requests.share}
              fullWidth
              onPress={() => {
                Share.share({ message: done.message }).catch(() => undefined);
              }}
            />
          </>
        ) : (
          <Card>
            <Text variant="label" color="textSecondary">
              {m.requests.replayBody}
            </Text>
          </Card>
        )}
        <Button label={m.requests.view} variant="secondary" fullWidth onPress={() => router.replace({ pathname: "/request/[id]", params: { id: done.id } })} />
      </Screen>
    );
  }

  return (
    <Screen>
      <ScreenHeader title={m.requests.newTitle} />

      <FormSection title={m.requests.howMuch}>
      <SegmentedControl label={m.requests.amountType} value={input.openAmount ? "open" : "fixed"} onChange={(v) => set("openAmount", v === "open")} options={[{ value: "fixed", label: m.requests.fixed }, { value: "open", label: m.requests.payerChooses }]} />
      {!input.openAmount ? <TextField label={m.requests.amount} value={input.amountText} onChangeText={(t) => set("amountText", t)} keyboardType={amountKeyboard(input.currency)} autoComplete="off" help={amountReading(input.amountText, input.currency)} error={errors.amount} /> : <Text variant="label" color="textSecondary">{m.requests.payerChoosesBody}</Text>}
      <SegmentedControl label={m.requests.currency} value={input.currency} onChange={(c) => set("currency", c)} options={CURRENCIES.map((c: SupportedCurrency) => ({ value: c, label: c }))} />
      </FormSection>

      <FormSection title={m.requests.whereTo}>
      <SegmentedControl label={m.requests.destinationType} value={input.destinationType} onChange={(v) => set("destinationType", v)} options={[{ value: "momo_phone", label: m.common.phoneNumber }, { value: "merchant_code", label: m.requests.merchant }]} />
      <TextField
        label={input.destinationType === "momo_phone" ? m.common.mobileNumber : m.common.merchantCode}
        value={input.destination}
        onChangeText={(t) => set("destination", t)}
        keyboardType="phone-pad"
        autoComplete="off"
        error={errors.destination}
      />
      </FormSection>

      <FormSection title={m.requests.payerSees}>
      <TextField label={m.requests.payerName} value={input.name} onChangeText={(t) => set("name", t)} maxLength={80} error={errors.name} />
      <TextField label={m.requests.descriptionField} value={input.description ?? ""} onChangeText={t => set("description", t)} maxLength={280} error={errors.description} />
      <TextField label={m.common.referenceOptional} value={input.reference} onChangeText={(t) => set("reference", t)} maxLength={64} error={errors.reference} />

      <Text variant="label" color="textSecondary">
        {m.requests.validFor}
      </Text>
      <FilterBar label={m.requests.validFor} allLabel={null} showLabel={false} options={EXPIRY_CHOICES.map((x) => ({ value: String(x.hours), label: x.label }))} value={String(input.expiresInHours)} onChange={(v) => v && set("expiresInHours", Number(v) as typeof input.expiresInHours)} />
      </FormSection>

      {formError ? (
        <Text variant="label" color="attention" accessibilityRole="alert">
          {formError}
        </Text>
      ) : null}
      <Button label={m.requests.create} loading={busy} onPress={submit} fullWidth />
    </Screen>
  );
}
