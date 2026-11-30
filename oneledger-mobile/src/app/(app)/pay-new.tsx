import { PartnerPlacement } from "@/features/partners/PartnerOfferCard";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ScrollView, View } from "react-native";

import { createPayIntent, fetchSaveOnOffer, startSaveOn } from "@/api/mobile-api";
import { getPaymentTemplate } from "@/features/pay/activity";
import { getPayConfigCache } from "@/features/pay/config-cache";
import { SAVE_ON } from "@/features/save-on/messages";
import { SaveOnOfferCard } from "@/features/save-on/SaveOnOfferCard";
import type { SaveOnOffer } from "@/features/save-on/types";
import { Button, Card, Chip, EmptyState, Screen, ScreenHeader, Text, TextField } from "@/components/ds";
import { savePhoneContact } from "@/features/pay/phone-contacts";
import { useTheme } from "@/theme/ThemeProvider";
import { ContactPickButton, SaveContactToggle } from "@/features/pay/ContactControls";
import { posterPrefill } from "@/features/scan/poster";
import { createKeyTracker } from "@/features/pay/key";
import { PAY_COPY } from "@/features/pay/messages";
import { parseRecipient, type PayKind } from "@/features/pay/new-form";
import { loadPayableAccounts } from "@/features/pay/payment-accounts";
import { formatLocalMsisdn } from "@/features/pay/target";
import {
  createTrustedRecipient,
  getRecentRecipients,
  getTrustedRecipients,
  recentsFor,
  recentsNotSaved,
  recipientsFor,
} from "@/features/pay/recipients";
import { useQuery } from "@/hooks/useQuery";
import { space } from "@/theme/tokens";

const MAX_RWF = 999_999_999;

function parseAmountRwf(text: string): number | null {
  const cleaned = text.replace(/[,\s]/g, "");
  if (!/^\d{1,9}$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return n > 0 && n <= MAX_RWF ? n : null;
}

// Start a payment from the Pay button: who, from which account, how much. Like
// "Pay X again" it only prepares a draft; the next screen shows the code to dial
// and nothing is charged or sent from here. The type is read from the route but
// anything other than the two supported kinds shows nothing to pay.
export default function PayNew() {
  const { colors } = useTheme();
  const params = useLocalSearchParams<{ amount?: string; type?: string; saved?: string; template?: string; to?: string; name?: string; merchantCode?: string; merchantName?: string }>();
  const kind: PayKind | null =
    params.type === "pay_person" || params.type === "pay_merchant" ? params.type : null;

  const load = useCallback(async () => (kind ? loadPayableAccounts(kind) : []), [kind]);
  const { data: accounts, loading, error } = useQuery(load);

  // Saved and recent recipients are a convenience: if they can't be read the form still works by typing.
  const loadPeople = useCallback(async () => {
    if (!kind) return { saved: [], recent: [] };
    const [saved, recent] = await Promise.all([
      getTrustedRecipients().catch(() => []),
      getRecentRecipients().catch(() => []),
    ]);
    return { saved: recipientsFor(kind, saved), recent: recentsFor(kind, recent) };
  }, [kind]);
  const { data: people } = useQuery(loadPeople);

  const tracker = useRef(createKeyTracker()).current;
  const inFlight = useRef(false);
  const [recipientText, setRecipientText] = useState(() => posterPrefill(params).merchantCode);
  const [name, setName] = useState(() => posterPrefill(params).name);
  const [amountText, setAmountText] = useState(params.amount ?? "");
  const [accountId, setAccountId] = useState<string | null>(null);
  // "Save as contact": the number/code is kept under Saved contacts (People and merchants) after the draft is prepared.
  const [saveContact, setSaveContact] = useState(false);
  const [prefilled, setPrefilled] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  // Why a phone contact could not be used: shown under the number it was meant to fill.
  const [amountProblem, setAmountProblem] = useState<string | null>(null);
  const [contactBusy, setContactBusy] = useState(false);
  const [offerRevision, setOfferRevision] = useState(0);
  useFocusEffect(useCallback(() => { setOfferRevision((v) => v + 1); }, []));
  const [contactProblem, setContactProblem] = useState<string | null>(null);

  // Opened from a payment template: fill the recipient and the usual amount once.
  // (A template keeps only a masked phone number, so for a person the full number
  // comes from the saved contact it was linked to; otherwise it is left to type.)
  const loadTemplate = useCallback(async () => {
    if (!params.template) return null;
    const t = await getPaymentTemplate(params.template).catch(() => null);
    if (!t) return null;
    const contact = t.trustedRecipientId ? (await getTrustedRecipients().catch(() => [])).find((r) => r.id === t.trustedRecipientId) : undefined;
    return { template: t, contact };
  }, [params.template]);
  const { data: tpl } = useQuery(loadTemplate);
  const [templateApplied, setTemplateApplied] = useState(false);
  if (!templateApplied && tpl) {
    setTemplateApplied(true);
    const { template, contact } = tpl;
    const number = contact?.msisdn ? formatLocalMsisdn(contact.msisdn) : (contact?.merchantCode ?? template.merchantCode ?? "");
    if (number) setRecipientText(number);
    setName(contact?.name ?? template.recipientName ?? "");
    if (template.defaultAmountMinor) setAmountText(String(template.defaultAmountMinor));
  }

  // Opened from a person's page ("Pay this person"): their number or code and name, once.
  const [linkApplied, setLinkApplied] = useState(false);
  if (!linkApplied && (params.to || params.name) && !params.saved && !params.template) {
    setLinkApplied(true);
    if (params.to) setRecipientText(params.to);
    if (params.name) setName(params.name);
  }

  // Opened from a saved contact: fill its number and name once.
  if (!prefilled && people && params.saved) {
    const found = people.saved.find((r) => r.id === params.saved);
    setPrefilled(true);
    if (found) {
      setRecipientText(found.msisdn ? formatLocalMsisdn(found.msisdn) : (found.merchantCode ?? ""));
      setName(found.name);
    }
  }

  // The first account that can do the job is preselected (like the web form).
  const chosenId = accounts?.find((a) => a.id === accountId)?.id ?? accounts?.[0]?.id ?? null;

  // Save On: whether the person chose to send over eKash, and the server's offer for this
  // amount. The server decides the parts; nothing is computed here. Hidden unless the
  // server says Save On is on for this user.
  const splitsOn = getPayConfigCache()?.paySplits === true;
  const [overEkash, setOverEkash] = useState(false);
  const [offerFor, setOfferFor] = useState<{ key: string; offer: SaveOnOffer | null; problem?: string } | null>(null);
  const [saveOnBusy, setSaveOnBusy] = useState(false);
  const typedAmount = parseAmountRwf(amountText);
  const offerKey =
    splitsOn && kind && chosenId && parseRecipient(kind, recipientText).ok && typedAmount !== null ? JSON.stringify([kind, overEkash, chosenId, recipientText, typedAmount, offerRevision]) : null;
  const offer = offerKey !== null && offerFor?.key === offerKey ? offerFor.offer : null;
  useEffect(() => {
    if (offerKey === null || !kind || typedAmount === null) return;
    let cancelled = false;
    const handle = setTimeout(async () => {
      const r = parseRecipient(kind, recipientText);
      if (!r.ok || !chosenId) return;
      try {
        const res = await fetchSaveOnOffer({
          paymentType: kind,
          amountMinor: typedAmount,
          networkSlug: overEkash ? "ekash" : undefined,
          sourceAccountId: chosenId ?? undefined,
          recipientMsisdn: r.ok ? r.msisdn : undefined,
        });
        // Surface a failed check separately from a successful check with no offer.
        if (!cancelled) setOfferFor({ key: offerKey, offer: res.ok ? res.offer : null, problem: res.ok ? undefined : res.message });
      } catch {
        if (!cancelled) setOfferFor({ key: offerKey, offer: null, problem: "Couldn't check transfer fees. Try preparing the payment again." });
      }
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(handle);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offerKey]);


  if (!kind) {
    return (
      <Screen>
        <EmptyState title="Nothing to pay here" description="Open Pay and choose a person or a merchant." />
      </Screen>
    );
  }

  const person = kind === "pay_person";

  async function submit() {
    if (inFlight.current || !kind) return;
    setMessage(null);
    const recipient = parseRecipient(kind, recipientText);
    if (!recipient.ok) return setContactProblem(recipient.message);
    const amount = parseAmountRwf(amountText);
    if (amount === null) return setAmountProblem("Enter an amount greater than zero, in whole RWF.");
    if (!chosenId) return setMessage("Choose the account to pay from.");
    if (saveContact && !name.trim()) return setMessage("Add a name to save this contact, or turn saving off.");

    inFlight.current = true;
    setSubmitting(true);
    try {
      // Recheck on the explicit tap: do not miss an offer while the debounce is
      // pending, or keep an old preference after returning from Save On settings.
      if (splitsOn && !offer) {
        const checked = await fetchSaveOnOffer({ paymentType: kind, amountMinor: amount,
          sourceAccountId: chosenId, recipientMsisdn: recipient.msisdn,
          networkSlug: overEkash ? "ekash" : undefined });
        if (!checked.ok || checked.offer) {
          if (offerKey) setOfferFor({ key: offerKey, offer: checked.ok ? checked.offer : null,
            problem: checked.ok ? undefined : checked.message });
          if (!checked.ok) setMessage(checked.message);
          return;
        }
      }
      if (offer?.kind === "capacity") {
        return setMessage("Use the split option above for this amount.");
      }
      const key = tracker.keyFor([kind, recipient.msisdn ?? recipient.merchantCode, chosenId, amount, overEkash].join("|"));
      const result = await createPayIntent({
        paymentType: kind,
        networkSlug: overEkash ? "ekash" : undefined,
        amountMinor: amount,
        idempotencyKey: key,
        recipientName: name.trim() || undefined,
        recipientMsisdn: recipient.msisdn,
        merchantCode: recipient.merchantCode,
        sourceAccountId: chosenId,
      });
      if (!result.ok) return setMessage(result.message);
      const contactNote = saveContact ? await createTrustedRecipient({
        name, kind: person ? "phone" : "merchant",
        number: recipient.msisdn ? `0${recipient.msisdn.slice(3)}` : (recipient.merchantCode ?? ""),
        trusted: false,
      }) : null;
      router.replace({ pathname: "/pay/[id]", params: { id: result.intent.id, ...(contactNote ? { contactNote } : {}) } });
    } catch {
      setMessage("Couldn't prepare this payment. Try again.");
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  // Start the split: the plan and part 1 (an ordinary draft). Nothing is charged or sent.
  async function onSaveOn() {
    if (inFlight.current || !kind) return;
    setMessage(null);
    const recipient = parseRecipient(kind, recipientText);
    if (!recipient.ok) return setContactProblem(recipient.message);
    const amount = parseAmountRwf(amountText);
    if (amount === null) return setAmountProblem("Enter an amount greater than zero, in whole RWF.");
    if (!chosenId) return setMessage("Choose the account to pay from.");
    if (saveContact && !name.trim()) return setMessage("Add a name to save this contact, or turn saving off.");
    inFlight.current = true;
    setSaveOnBusy(true);
    try {
      const key = tracker.keyFor(["save-on", kind, recipient.msisdn ?? recipient.merchantCode, chosenId, amount, overEkash].join("|"));
      const result = await startSaveOn({
        paymentType: kind,
        amountMinor: amount,
        idempotencyKey: key,
        recipientName: name.trim() || undefined,
        recipientMsisdn: recipient.msisdn,
        merchantCode: recipient.merchantCode,
        sourceAccountId: chosenId,
        networkSlug: overEkash ? "ekash" : undefined,
      });
      if (!result.ok) return setMessage(result.message);
      const contactNote = saveContact ? await createTrustedRecipient({
        name, kind: person ? "phone" : "merchant",
        number: recipient.msisdn ? `0${recipient.msisdn.slice(3)}` : (recipient.merchantCode ?? ""),
        trusted: false,
      }) : null;
      router.replace({ pathname: "/pay/[id]", params: { id: result.intent.id, ...(contactNote ? { contactNote } : {}) } });
    } catch {
      setMessage("Couldn't prepare this payment. Try again.");
    } finally {
      inFlight.current = false;
      setSaveOnBusy(false);
    }
  }

  const onlyAccount = accounts && accounts.length === 1 ? accounts[0] : null;

  return (
    <Screen>
      <ScreenHeader title={person ? "Pay a person" : "Pay a merchant"} />
      <Card style={{ backgroundColor: colors.accentBg, gap: space[1] }}>
        <Text variant="heading">{person ? "Who are you paying?" : "Pay a business"}</Text>
        <Text color="textSecondary">{person ? "Choose a contact or enter their number." : "Enter the merchant code and amount."}</Text>
      </Card>
      {/* Sponsored, at the top when the platform places it there; otherwise below the form. */}
      <PartnerPlacement slot="top" id={person ? "pay-person" : "pay-merchant"} paused={submitting || recipientText.length > 0 || amountText.length > 0}/>

      {people && people.saved.length > 0 ? (
        <View style={{ gap: space[1] }}>
          <Text variant="caption" color="textMuted">
            Saved contacts
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space[2] }} keyboardShouldPersistTaps="handled">
            {people.saved.map((r) => (
              <Chip
                key={r.id}
                label={r.trusted ? `${r.name} (trusted)` : r.name}
                selected={recipientText === (r.msisdn ? formatLocalMsisdn(r.msisdn) : (r.merchantCode ?? ""))}
                onPress={() => {
                  setRecipientText(r.msisdn ? formatLocalMsisdn(r.msisdn) : (r.merchantCode ?? ""));
                  setName(r.name);
                  setSaveContact(false);
                  setContactProblem(null);
                  setMessage(null);
                }}
              />
            ))}
          </ScrollView>
        </View>
      ) : null}

      <TextField
        prominent
        label={person ? "Mobile number" : "Merchant code"}
        value={recipientText}
        onChangeText={(t) => {
          setRecipientText(t);
          setContactProblem(null);
        }}
        error={contactProblem ?? undefined}
        keyboardType="phone-pad"
        placeholder={person ? "Enter mobile number" : "Enter merchant code"}
        editable={!submitting}
        // A merchant code isn't something a phone contact holds, so the contact book is for people.
        trailing={
          person ? (
            <ContactPickButton
              onPicked={(c) => {
                setRecipientText(c.number);
                // The saved name fills in, and can still be changed before paying.
                if (c.name) setName(c.name);
                setSaveContact(false);
                setContactProblem(null);
                setMessage(null);
              }}
              onProblem={setContactProblem}
            />
          ) : undefined
        }
      />

      <TextField
        prominent
        label="Amount (RWF)"
        value={amountText}
        onChangeText={(t) => { setAmountText(t); setAmountProblem(null); setMessage(null); }}
        keyboardType="number-pad"
        placeholder="Enter amount"
        returnKeyType="done"
        error={amountProblem ?? undefined}
        editable={!submitting}
      />

      <TextField
        label="Name (optional)"
        value={name}
        onChangeText={(t) => { setName(t); setMessage(null); }}
        placeholder={person ? "Who is this?" : "Business name"}
        editable={!submitting}

      />

      <View style={{ gap: space[2] }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: space[2] }}>
          <SaveContactToggle value={saveContact} onChange={setSaveContact} />
          <Text color="textSecondary">Save in OneLedger for next time</Text>
        </View>
        {person ? <Button label="Add to phone contacts" variant="ghost" loading={contactBusy} onPress={async () => {
          setContactBusy(true);
          const result = await savePhoneContact(name, recipientText);
          setContactBusy(false);
          if (!result.ok) setContactProblem(result.message);
        }} /> : null}
      </View>

      {people && recentsNotSaved(people.recent, people.saved).length > 0 ? (
        <View style={{ gap: space[1] }}>
          <Text variant="caption" color="textMuted">
            Recent
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space[2] }} keyboardShouldPersistTaps="handled">
            {recentsNotSaved(people.recent, people.saved).map((r, i) => (
              <Chip key={`${r.name}-${i}`} label={r.name} selected={name === r.name} onPress={() => setName(r.name)} />
            ))}
          </ScrollView>
        </View>
      ) : null}

      {loading && !accounts ? (
        <Text variant="label" color="textMuted">
          Loading your accounts…
        </Text>
      ) : error ? (
        <Text variant="label" color="attention">
          Couldn&apos;t load your accounts. Go back and try again.
        </Text>
      ) : accounts && accounts.length === 0 ? (
        <Text variant="label" color="textSecondary">
          {person
            ? "You need a mobile-money account in OneLedger to prepare a payment."
            : "Merchant payments need an MTN MoMo account in OneLedger."}
        </Text>
      ) : onlyAccount ? (
        <Text variant="label" color="textMuted">
          Paying from {onlyAccount.name}
        </Text>
      ) : (
        <View style={{ gap: space[1] }}>
          <Text variant="caption" color="textMuted">
            Pay from
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space[2] }}>
            {(accounts ?? []).map((a) => (
              <Chip key={a.id} label={a.name} selected={a.id === chosenId} onPress={() => setAccountId(a.id)} />
            ))}
          </ScrollView>
        </View>
      )}

      {person ? (
        <View style={{ gap: space[1] }}>
          <View style={{ flexDirection: "row" }}>
            <Chip label={SAVE_ON.ekashChoice} selected={overEkash} onPress={() => setOverEkash((v) => !v)} />
          </View>
          <Text variant="caption" color="textMuted">
            {overEkash ? "From your MTN MoMo account to another mobile wallet." : "Select eKash to send to a different network."}
          </Text>
        </View>
      ) : null}

      {offer ? <SaveOnOfferCard offer={offer} busy={saveOnBusy} onAccept={onSaveOn} onLearnMore={() => router.push("/save-on")} /> : null}
      {splitsOn && !offer ? (
        <Card style={{ gap: space[1] }}>
          <Text variant="bodyStrong" color="accent">Save On</Text>
          <Text color="textSecondary" accessibilityLiveRegion="polite">
            {offerKey && parseRecipient(kind, recipientText).ok
              ? offerFor?.key !== offerKey ? "Checking for lower fees…"
                : offerFor.problem ?? "No split suggested for this payment. Check your Save On settings, or continue with one transfer."
              : "Enter a number and amount to check for lower transfer fees."}
          </Text>
          <Button label={SAVE_ON.learnMore} variant="ghost" onPress={() => router.push("/save-on")} />
        </Card>
      ) : null}
      {message ? <Text color="attention" accessibilityRole="alert">{message}</Text> : null}
      <Text variant="caption" color="textMuted">{PAY_COPY.feeNotice}</Text>

      <Button
        label={offer?.kind === "fee_saving" ? "Send as one transfer" : "Prepare payment"}
        size="lg"
        fullWidth
        loading={submitting}
        disabled={saveOnBusy || !accounts || accounts.length === 0}
        onPress={submit}
      />
      {/* Sponsored, below the form and the main action; rotation pauses while the form is in use. */}
      <PartnerPlacement slot="bottom" id={person ? "pay-person" : "pay-merchant"} paused={submitting || recipientText.length > 0 || amountText.length > 0}/>
    </Screen>
  );
}
