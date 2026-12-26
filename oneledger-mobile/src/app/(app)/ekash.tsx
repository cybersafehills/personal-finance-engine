import Feather from "@expo/vector-icons/Feather";
import * as Linking from "expo-linking";
import { useCallback, useState } from "react";
import { ScrollView, Share, View } from "react-native";

import { Button, Card, Chip, Screen, ScreenHeader, Text, TextField } from "@/components/ds";
import { ContactPickButton, SaveContactToggle } from "@/features/pay/ContactControls";
import { loadOwnBankContacts } from "@/features/pay/quick-contacts";
import { useFinishAtHome } from "@/features/pay/payment-update";
import { createTrustedRecipient, ekashRecipients, getTrustedRecipients } from "@/features/pay/recipients";
import { normalizeRwandaMsisdn } from "@/features/pay/target";
import { buildEkashCode, ekashBlank, ekashShareText } from "@/features/ussd/ekash";
import { useQuery } from "@/hooks/useQuery";
import { radii, space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { useMessages } from "@/i18n/messages";
import { serverText } from "@/features/pay/server-text";

// "Use eKash": send money to a bank account or a Mobile Money wallet through the
// eKash national network. Enter the receiver's ID (a phone number or an account
// number) and the amount, or pick someone you saved; the code is built for you and
// opens in your dialer. It never dials by itself, and you approve it with your own PIN.
export default function Ekash() {
  const { colors } = useTheme();
  const m = useMessages().pay;
  const [receiverKind, setReceiverKind] = useState<"auto" | "phone" | "account">("auto");
  const [receiver, setReceiver] = useState("");
  const [amount, setAmount] = useState("");
  const [name, setName] = useState("");
  const [reference, setReference] = useState("");
  const [saveContact, setSaveContact] = useState(false);
  const finishAtHome = useFinishAtHome();
  const [note, setNote] = useState<string | null>(null);
  // Why a phone contact could not be used: shown right under the Receiver's ID, where it is seen.
  const [contactProblem, setContactProblem] = useState<string | null>(null);

  // Saved contacts are a convenience: if they can't be read the page still works by typing.
  // Their own bank accounts come first, then the people they saved.
  const loadContacts = useCallback(async () => {
    const [banks, saved] = await Promise.all([loadOwnBankContacts().catch(() => []), getTrustedRecipients().catch(() => [])]);
    return [...banks.map((b) => ({ id: b.key, name: b.name, kind: "other", receiverId: b.number })), ...ekashRecipients(saved)];
  }, []);
  const { data: contacts } = useQuery(loadContacts);

  const touched = receiver.trim() !== "" || amount.trim() !== "";
  const phone = /^[+\d\s()-]+$/.test(receiver) ? normalizeRwandaMsisdn(receiver) : null;
  const code = receiverKind === "phone" && receiver.trim() && !phone
    ? { ok: false as const, error: m.ekash.badNumber }
    : buildEkashCode(receiverKind !== "account" && phone ? `0${phone.slice(3)}` : receiver, amount);
  const ready = code.ok ? code : null;

  async function onPay() {
    if (!ready) return;
    setNote(null);
    if (saveContact) {
      if (!name.trim()) return setNote(m.ekash.needName);
      // Best effort: a duplicate, or a write that is switched off, never blocks the payment.
      const saved = await createTrustedRecipient({ name, kind: receiverKind !== "account" && phone ? "phone" : "account", number: receiver.trim(), trusted: false });
      if (saved) setNote(saved);
    }
    try {
      await Linking.openURL(ready.telHref);
      finishAtHome(null);
    } catch {
      setNote(m.ekash.dialFailed);
    }
  }

  async function onShare() {
    if (!ready) return;
    try {
      await Share.share({ message: ekashShareText(ready.display, reference) });
    } catch {
      // Sharing cancelled: nothing to do.
    }
  }

  return (
    <Screen>
      <ScreenHeader title={m.ekash.title} subtitle={m.ekash.subtitle} />

      <View
        accessibilityRole="summary"
        style={{ flexDirection: "row", alignItems: "center", gap: space[3], padding: space[3], borderRadius: radii.control, backgroundColor: colors.ekashBg, borderWidth: 1, borderColor: colors.ekash }}
      >
        <View style={{ width: 32, height: 32, borderRadius: radii.pill, backgroundColor: colors.ekashSolid, alignItems: "center", justifyContent: "center" }}>
          <Feather name="repeat" size={16} color={colors.onSolid} />
        </View>
        <Text variant="label" style={{ flex: 1, color: colors.ekashNavy }}>
          {m.ekash.about}
        </Text>
      </View>

      {contacts && contacts.length > 0 ? (
        <View style={{ gap: space[1] }}>
          <Text variant="caption" color="textMuted">
            {m.ekash.savedContacts}
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space[2] }} keyboardShouldPersistTaps="handled">
            {contacts.map((r) => (
              <Chip
                key={r.id}
                label={r.name}
                selected={receiver === r.receiverId}
                onPress={() => {
                  setReceiverKind(r.kind === "phone" ? "phone" : "account");
                  setContactProblem(null);
                  setReceiver(r.receiverId);
                  setName(r.name);
                  setSaveContact(false);
                }}
              />
            ))}
          </ScrollView>
        </View>
      ) : null}

      <Card style={{ gap: space[3] }}>
        <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
          {([['auto', m.ekash.auto], ['phone', m.ekash.mobileMoney], ['account', m.ekash.bankAccount]] as const).map(([kind, label]) => <Chip key={kind} label={label} selected={receiverKind === kind} onPress={() => { setReceiverKind(kind); setContactProblem(null); setNote(null); }} />)}
        </View>
        <TextField
          prominent
          label={m.ekash.receiverId}
          value={receiver}
          onChangeText={(t) => {
            setReceiver(t);
            setContactProblem(null);
          }}
          error={contactProblem ?? undefined}
          placeholder={m.ekash.receiverPlaceholder}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType={receiverKind === "phone" ? "phone-pad" : "default"}
          maxLength={80}
          help={receiverKind === "account" ? m.ekash.accountHelp : undefined}
          trailing={receiverKind === "account" ? undefined :
            <ContactPickButton
              onPicked={(c) => {
                setReceiverKind("phone");
                setReceiver(c.number);
                if (c.name) setName(c.name);
                setSaveContact(false);
                setContactProblem(null);
                setNote(null);
              }}
              onProblem={setContactProblem}
            />
          }
        />
        <TextField label={m.common.amountRwf} value={amount} onChangeText={setAmount} placeholder="5000" keyboardType="number-pad" />
        <TextField
          prominent
          label={m.common.nameOptional}
          value={name}
          onChangeText={setName}
          placeholder={m.ekash.who}
          trailing={<SaveContactToggle value={saveContact} onChange={setSaveContact} />}
          help={saveContact ? m.ekash.willBeSaved : undefined}
        />
        <TextField
          prominent
          label={m.common.referenceOptional}
          value={reference}
          onChangeText={setReference}
          placeholder={m.ekash.referencePlaceholder}
          maxLength={60}
        />
        <Text variant="caption" color="textMuted">
          {m.ekash.referenceNote}
        </Text>
      </Card>

      <Card style={{ gap: space[3] }}>
        <Text variant="label" color="textMuted">
          {m.ekash.yourCode}
        </Text>
        <Text
          variant="display"
          accessibilityLabel={ready ? m.flow.codeToDialValue(ready.display) : m.ekash.notReady}
          style={{ fontSize: 26, lineHeight: 32, color: ready ? colors.ekashNavy : colors.textMuted }}
        >
          {ready ? ready.display : ekashBlank()}
        </Text>
        {!ready ? (
          <Text variant="label" color={touched ? "attention" : "textMuted"} accessibilityLiveRegion="polite">
            {touched && !code.ok ? serverText(code.error) : m.ekash.prompt}
          </Text>
        ) : null}
        <Button label={m.ekash.pay} fullWidth disabled={!ready} onPress={onPay} />
        <Button label={m.common.shareOrCopyCode} variant="secondary" fullWidth disabled={!ready} onPress={onShare} />
        {note ? (
          <Text variant="caption" color="textSecondary" accessibilityRole="alert">
            {note}
          </Text>
        ) : null}
      </Card>
    </Screen>
  );
}
