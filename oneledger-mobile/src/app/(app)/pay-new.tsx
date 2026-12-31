import Animated, { StretchInX, ReduceMotion } from "react-native-reanimated";
import { PartnerPlacement } from "@/features/partners/PartnerOfferCard";
import { PayPromptCard } from "@/features/app-experience/PayPromptCard";
import { usePayPrompt } from "@/features/app-experience/payPrompt";
import { Stack, router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useContext, useEffect, useRef, useState } from "react";
import * as Linking from "expo-linking";
import { AppState, BackHandler, Keyboard, KeyboardAvoidingView, Pressable, ScrollView, Share, StyleSheet, TextInput, View, useWindowDimensions, type TextInputInstance, type ViewInstance } from "react-native";
import { SafeAreaInsetsContext, SafeAreaView } from "react-native-safe-area-context";
import { useNavigationChrome } from "@/components/shell/NavigationChromeContext";

import { createPayIntent, fetchSaveOnOffer, fetchSaveOnPrefs, startSaveOn } from "@/api/mobile-api";
import { openedWithValues } from "@/features/pay/opened-with";
import { WalletLogo } from "@/components/brand/ProviderLogo";
import { ReceiverField } from "@/features/pay/ReceiverField";
import { Keypad } from "@/features/pay/Keypad";
import { BlinkingCursor } from "@/features/pay/BlinkingCursor";
import { PaymentClearButton } from "@/features/pay/PaymentClearButton";
import { QuickRow } from "@/features/pay/QuickRow";
import { loadOwnBankContacts, loadQuickContacts, type QuickContact } from "@/features/pay/quick-contacts";
import Feather from "@expo/vector-icons/Feather";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { ServiceTiles } from "@/features/pay/ServiceTiles";
import { getPaymentTemplate } from "@/features/pay/activity";
import { getPayConfigCache, getPayConfigForDisplay } from "@/features/pay/config-cache";
import { MinimalSaveOnSheet } from "@/features/save-on/MinimalSaveOnSheet";
import { SaveOnLine } from "@/features/save-on/SaveOnLine";
import { SaveOnStatusRow } from "@/features/save-on/SaveOnStatusRow";
import { SaveOnBanner, SaveOnSheet } from "@/features/save-on/SaveOnSheet";
import type { SaveOnOffer, SingleTransferFee } from "@/features/save-on/types";
import { handOffPayment } from "@/features/pay/hand-off";
import { useFinishAtHome } from "@/features/pay/payment-update";
import type { AfterFee } from "@/features/pay/paying-balance";
import { Button, EmptyState, Screen, ScreenHeader, Text, TextField } from "@/components/ds";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { MAX_FONT_SCALE, fonts } from "@/theme/typography";
import { ContactPickButton, SaveContactToggle } from "@/features/pay/ContactControls";
import { pickPhoneContact, saveCodeAsPhoneContact, savePhoneContact } from "@/features/pay/phone-contacts";
import { loadSavedCodes, removeCode, saveCode, telHrefForCode, type SavedCode } from "@/features/pay/saved-codes";
import { useAppContent } from "@/features/app-content/content";
import { buildEkashCode, ekashShareText } from "@/features/ussd/ekash";
import { posterPrefill } from "@/features/scan/poster";
import { accountNetwork, formatLocalMsisdn } from "@/features/pay/target";
import { missingDigitsNote, readReceiver, receiverLabel, receiverProblem, type ReceiverChoice } from "@/features/pay/receiver";
import { AccountPicker } from "@/features/pay/AccountPicker";
import { AmountPresets } from "@/features/pay/AmountPresets";
import { PayingBalanceLine } from "@/features/pay/PayingBalanceLine";
import { AfterSendingCard } from "@/features/pay/AfterSendingCard";
import { BalanceIsland } from "@/features/pay/BalanceIsland";
import { createKeyTracker } from "@/features/pay/key";
import { type PayKind } from "@/features/pay/new-form";
import { loadPayableAccounts } from "@/features/pay/payment-accounts";
import { readWholeRwf } from "@/lib/amount-input";
import { formatRwf, localizeAmount } from "@/lib/money";
import {
  createTrustedRecipient,
  getTrustedRecipients,
  recipientsFor,
} from "@/features/pay/recipients";
import { useQuery } from "@/hooks/useQuery";
import { space } from "@/theme/tokens";
import { useSessionUserId } from "@/features/auth/SessionProvider";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { usePaymentDraft } from "@/features/pay/usePaymentDraft";
import { pageHeader } from "@/components/shell/pageHeader";
import { useMinimalMode } from "@/features/app-experience/MinimalTheme";
import { PressableScale } from "@/components/ds/PressableScale";
import { useMessages } from "@/i18n/messages";
import { serverText } from "@/features/pay/server-text";
import { keyboardBehavior } from "@/lib/keyboard";

// The Pay screen: choose what the payment is for, dial the number and amount on the
// pad, and tap Pay once. That tap prepares the payment and opens the phone's dialer
// with the code the server built. OneLedger sends no money: the provider asks for
// approval and the PIN on the phone. Who and how much are written beside the button,
// because this tap is the review. Whenever the code can't be dialled, the review
// screen shows it instead.
/** Room for every digit at the same type size (about 30pt each), growing with the phone's text size. */
export const amountWidth = (text: string, fontScale: number) =>
  Math.ceil(Math.max(1, text.length) * 30 * Math.min(Math.max(fontScale, 1), MAX_FONT_SCALE)) + 12;

export default function PayNew() {
  const m = useMessages().pay;
  const { fontScale, width } = useWindowDimensions();
  const params = useLocalSearchParams<{ type?: string; contact?: string; saved?: string; template?: string; to?: string; name?: string; merchantCode?: string; merchantName?: string; amount?: string }>();
  // One screen for people, banks and merchants; the receiver decides which. A type this
  // screen can't handle shows nothing to pay.
  const supported = params.type === undefined || params.type === "pay_person" || params.type === "pay_merchant";
  const [services, setServices] = useState(false);
  const styles = useStyles();
  const payPrompt = usePayPrompt();
  // The Express pop-up sits just below this box.
  const receiverBox = useRef<ViewInstance>(null);
  // Minimal's who-to-pay field: focused whenever the page shows, so the keypad is always up.
  const whoField = useRef<TextInputInstance>(null);
  const amountBox = useRef<TextInputInstance>(null);
  const { colors } = useTheme();

  // Every mobile-money account: a merchant code additionally needs the chosen one to be MTN.
  const load = useCallback(() => loadPayableAccounts("pay_person"), []);
  const { data: accounts, error } = useQuery(load);
  const loading = !accounts && !error;

  // Saved recipients are a convenience: if they can't be read the form still works by typing.
  const loadPeople = useCallback(async () => {
    const saved = await getTrustedRecipients().catch(() => []);
    return [...recipientsFor("pay_person", saved), ...recipientsFor("pay_merchant", saved)];
  }, []);
  const { data: people } = useQuery(loadPeople);

  // What the digits are, when something already knows: a poster or scan fills a merchant
  // code, and the person can correct a reading.
  const [receiverChoice, setReceiverChoice] = useState<{ text: string; choice: ReceiverChoice } | null>(() => {
    const code = posterPrefill(params).merchantCode;
    return code ? { text: code, choice: "merchant" } : null;
  });
  const [tracker] = useState(createKeyTracker);
  const inFlight = useRef(false);
  // The receiver whose Airtel menu was opened: the person comes back here to read the steps, so that is not leaving.
  const airtelFor = useRef<string | null>(null);
  const finishAtHome = useFinishAtHome();
  const [recipientText, setRecipientText] = useState(() => posterPrefill(params).merchantCode);
  const [name, setName] = useState(() => posterPrefill(params).name);
  const [amountText, setAmountText] = useState("");
  // What was last typed, key by key. A box holding anything else was filled in one go.
  const [typedNumber, setTypedNumber] = useState("");
  const [typedAmountDigits, setTypedAmountText] = useState("");
  const [accountId, setAccountId] = useState<string | null>(null);
  // "Save as contact": the number/code is kept under Saved contacts (People and merchants) after the draft is prepared.
  const [saveContact, setSaveContact] = useState(false);
  const [prefilled, setPrefilled] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  // Why a phone contact could not be used: shown under the number it was meant to fill.
  const [contactProblem, setContactProblem] = useState<string | null>(null);
  // Which box the dial pad types into; null while the phone's own keyboard is in use (the name).
  // Minimal mode asks in steps (09_MINIMAL_MODE.md): who to pay first, then the amount on
  // a keypad, then Send. Classic keeps one screen. Either way this screen is the only one
  // that prepares a payment.
  const minimal = useMinimalMode();
  const { keyboardHeight } = useNavigationChrome();
  // The context, not the hook, so the screen still renders without a provider (tests).
  const bottomInset = useContext(SafeAreaInsetsContext)?.bottom ?? 0;
  const [step, setStep] = useState<"receiver" | "amount">(() =>
    params.contact || params.to || params.saved || params.template || params.merchantCode || posterPrefill(params).merchantCode ? "amount" : "receiver");
  const [active, setActive] = useState<"number" | "amount" | null>(() => (params.contact || params.to || params.saved || params.template || params.merchantCode ? "amount" : "number"));
  // Someone picked from the row: their number is already known, so only the amount is asked.
  const [picked, setPicked] = useState<string | null>(null);
  const [moreName, setMoreName] = useState(false);
  const [restored, setRestored] = useState(false);
  const userId = useSessionUserId();
  const { activeId } = useActiveSpace();
  const draft = usePaymentDraft(userId, activeId, openedWithValues(params), {
    receiver: recipientText, name, amount: amountText, accountId,
    choice: receiverChoice?.text === recipientText ? receiverChoice.choice : null,
    request: tracker.snapshot(),
  }, (saved) => {
    setRecipientText(saved.receiver); setName(saved.name); setAmountText(saved.amount); setAccountId(saved.accountId);
    setReceiverChoice(saved.choice ? { text: saved.receiver, choice: saved.choice } : null);
    if (saved.request) tracker.restore(saved.request);
    setActive(saved.receiver ? "amount" : "number"); setRestored(true);
    if (saved.receiver) setStep("amount");
  }, {
    busy: () => inFlight.current || (airtelFor.current !== null && airtelFor.current === recipientText),
    // Left a second time without paying: the next visit starts at who to pay.
    expire: () => { startAgain(); setSheetFor(null); setServices(false); setStep("receiver"); },
  });

  // People paid before, rebuilt here from the user's own data.
  const loadQuick = useCallback(() => loadQuickContacts().catch(() => [] as QuickContact[]), []);
  const { data: quick } = useQuery(loadQuick);
  // Their own bank accounts, whose saved number fills in.
  const loadBanks = useCallback(() => loadOwnBankContacts().catch(() => [] as QuickContact[]), []);
  const { data: ownBanks } = useQuery(loadBanks);
  // Dial codes saved on this phone ride in the same row, first.
  const [codes, setCodes] = useState<SavedCode[]>([]);
  useEffect(() => { let on = true; void loadSavedCodes().then((c) => { if (on) setCodes(c); }); return () => { on = false; }; }, []);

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
    if (number) {
      setRecipientText(number);
      setReceiverChoice(template.type === "pay_merchant" ? { text: number, choice: "merchant" } : null);
    }
    setName(contact?.name ?? template.recipientName ?? "");
    if (template.defaultAmountMinor) setAmountText(String(template.defaultAmountMinor));
    if (number) setStep("amount");
  }

  // Opened from a person's page ("Pay this person"): their number or code and name, once.
  const [linkApplied, setLinkApplied] = useState(false);
  if (!linkApplied && (params.to || params.name || params.amount) && !params.saved && !params.template) {
    setLinkApplied(true);
    // "Pay now" on a recurring payment: the amount it was set up with, in whole RWF.
    if (typeof params.amount === "string" && /^[1-9]\d{0,11}$/.test(params.amount)) setAmountText(params.amount);
    if (params.to) {
      setRecipientText(params.to);
      if (params.type === "pay_merchant") setReceiverChoice({ text: params.to, choice: "merchant" });
    }
    if (params.name) setName(params.name);
  }

  // Opened from a saved contact: fill its number and name once.
  if (!prefilled && people && params.saved) {
    const found = people.find((r) => r.id === params.saved);
    setPrefilled(true);
    if (found) {
      const number = found.msisdn ? formatLocalMsisdn(found.msisdn) : (found.merchantCode ?? "");
      setRecipientText(number);
      setReceiverChoice(!found.msisdn && found.merchantCode ? { text: number, choice: "merchant" } : null);
      setName(found.name);
    }
  }

  const choose = (c: QuickContact) => {
    setServices(false);
    if (c.isCode) {
      // A saved dial code: it fills the box to dial; no payee and no amount.
      setRecipientText(c.number);
      setReceiverChoice(null);
      setName(c.name);
      setSaveContact(false);
      setMessage(null);
      setContactProblem(null);
      setPicked(c.key);
      setMoreName(false);
      setActive("number");
      return;
    }
    setRecipientText(c.number);
    setReceiverChoice(c.ownBank ? { text: c.number, choice: "account" } : c.kind === "pay_merchant" ? { text: c.number, choice: "merchant" } : null);
    setName(c.name === c.number ? "" : c.name);
    setSaveContact(false);
    setMessage(null);
    setContactProblem(null);
    setPicked(c.key);
    setMoreName(false);
    setActive("amount");
    setStep("amount");
  };
  // Opened from Home's Quick transfer. A key that isn't one of the user's own payees fills nothing.
  const [quickApplied, setQuickApplied] = useState(false);
  if (!quickApplied && quick && params.contact) {
    setQuickApplied(true);
    const found = quick.find((c) => c.key === params.contact);
    if (found) choose(found);
    else setActive("number");
  }

  // The first account that can do the job is preselected (like the web form).
  const missingDraftAccount = restored && !!accountId && !!accounts && !accounts.some(a => a.id === accountId);
  const chosenId = missingDraftAccount ? null : accounts?.find((a) => a.id === accountId)?.id ?? accounts?.[0]?.id ?? null;

  // Save On: whether the person chose to send over eKash, and the server's offer for this
  // amount. The server decides the parts; nothing is computed here. Hidden unless the
  // server says Save On is on for this user.
  const splitsOn = getPayConfigCache()?.paySplits === true;
  const { settings } = useAppContent();
  const payer = accountNetwork(accounts?.find((x) => x.id === chosenId)?.provider);
  const receiver = readReceiver(recipientText, payer, receiverChoice?.text === recipientText ? receiverChoice.choice : null);
  // A code typed with * and # is dialled as written: no draft, amount or account involved.
  const ussd = receiver.kind === "ussd" ? receiver : null;
  // The route follows from the receiver; there is nothing to switch on.
  const overEkash = receiver.kind === "ekash_wallet" || receiver.kind === "ekash_account";
  // Airtel has no verified eKash code carrying the receiver and amount, so its menu is opened instead.
  const airtelMenu = overEkash && receiver.via === "airtel";
  const kind: PayKind = receiver.kind === "merchant" || receiver.kind === "needs_mtn" ? "pay_merchant" : "pay_person";
  const overLimit = overEkash && (readWholeRwf(amountText) ?? 0) > settings.ekash_limit;
  const limitText = m.newPayment.ekashLimit(formatRwf(settings.ekash_limit));
  // eKash pays a wallet or a bank account; letters in an account ID need the phone's keyboard.
  // The phone-like merchant code and amount already checked once.
  const [checkedShort, setCheckedShort] = useState<string | null>(null);
  // A code from a link is shown first; this is the one the payer has seen.
  const [seenCode, setSeenCode] = useState<string | null>(null);
  // The last eKash code handed to the dialer, offered for sharing while the receiver is unchanged.
  const [dialled, setDialled] = useState<{ code: string; receiver: string } | null>(null);
  const [offerFor, setOfferFor] = useState<{ key: string; offer: SaveOnOffer | null; fee?: SingleTransferFee | null; problem?: boolean; off?: boolean } | null>(null);
  const [saveOnBusy, setSaveOnBusy] = useState(false);
  const [contactBusy, setContactBusy] = useState(false);
  // Bumped on return to this screen, so a changed Save On setting is asked about again.
  const [offerRevision, setOfferRevision] = useState(0);
  useFocusEffect(useCallback(() => { setOfferRevision((v) => v + 1); }, [setOfferRevision]));
  const typedAmount = readWholeRwf(amountText);
  const offerKey =
    splitsOn && kind === "pay_person" && receiver.kind === "momo" && typedAmount !== null ? JSON.stringify([chosenId, receiver.msisdn, typedAmount, offerRevision]) : null;
  const offer = offerKey !== null && offerFor?.key === offerKey ? offerFor.offer : null;
  const singleFee = offerKey !== null && offerFor?.key === offerKey ? offerFor.fee ?? null : null;
  useEffect(() => {
    if (offerKey === null || !kind || typedAmount === null || receiver.kind !== "momo") return;
    let cancelled = false;
    const msisdn = receiver.msisdn;
    const handle = setTimeout(async () => {
      const res = await Promise.resolve(fetchSaveOnOffer({ paymentType: kind, amountMinor: typedAmount, sourceAccountId: chosenId ?? undefined, recipientMsisdn: msisdn })).catch(() => null);
      const found = res?.ok ? res.offer : null;
      // No offer can mean Save On is switched off, which is worth saying.
      const prefs = res?.ok && !found ? await Promise.resolve().then(() => fetchSaveOnPrefs()).catch(() => null) : null;
      if (!cancelled) setOfferFor({ key: offerKey, offer: found, fee: res?.ok ? res.fee : null, problem: !res?.ok, off: prefs?.ok === true && !prefs.preferences.feeSavingEnabled });
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(handle);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offerKey]);


  // eKash: no Save On choice here (that's only over 10,000,000), but the fee is still worth knowing,
  // so "left after sending" can take it off.
  const ekashFeeKey = splitsOn && overEkash && !airtelMenu && !overLimit && typedAmount !== null ? JSON.stringify([chosenId, kind, typedAmount]) : null;
  const [ekashFeeFor, setEkashFeeFor] = useState<{ key: string; fee: SingleTransferFee | null } | null>(null);
  useEffect(() => {
    if (ekashFeeKey === null || typedAmount === null) return;
    let cancelled = false;
    const handle = setTimeout(async () => {
      const res = await Promise.resolve(fetchSaveOnOffer({ paymentType: kind, amountMinor: typedAmount, sourceAccountId: chosenId ?? undefined, networkSlug: "ekash" })).catch(() => null);
      if (!cancelled) setEkashFeeFor({ key: ekashFeeKey, fee: res?.ok ? res.fee : null });
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(handle);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ekashFeeKey]);
  const ekashFee = ekashFeeKey !== null && ekashFeeFor?.key === ekashFeeKey ? ekashFeeFor.fee : null;

  // Which offer's pop-up is open, and which one the person passed over for one transfer.
  const [sheetFor, setSheetFor] = useState<string | null>(null);
  const [passedFor, setPassedFor] = useState<string | null>(null);

  // The cursor follows the pad: the number box focuses itself, and the amount box is focused here.
  const typesAmount = active === "amount" && !ussd;
  useEffect(() => {
    if (typesAmount && !submitting) amountBox.current?.focus();
    else amountBox.current?.blur();
  }, [typesAmount, submitting, amountText]);

  // Minimal: coming back to who to pay (from the amount, Scan or a menu) brings the keypad back.
  useFocusEffect(useCallback(() => {
    if (!minimal || step !== "receiver") return;
    let t = setTimeout(() => whoField.current?.focus(), 250);
    // Also after the app was away: the page may have changed to this step while nobody was looking.
    const app = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      clearTimeout(t);
      t = setTimeout(() => whoField.current?.focus(), 250);
    });
    return () => { clearTimeout(t); app.remove(); };
  }, [minimal, step]));
  useEffect(() => {
    if (minimal && step === "receiver") whoField.current?.focus();
  }, [minimal, step]);

  // Minimal: Android's back on the amount step returns to who to pay, not out of the payment.
  const backToReceiver = minimal && step === "amount";
  useEffect(() => {
    if (!backToReceiver) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => { setMessage(null); setStep("receiver"); return true; });
    return () => sub.remove();
  }, [backToReceiver]);

  if (!supported) {
    return (
      <Screen>
        <EmptyState title={m.newPayment.nothingTitle} description={m.newPayment.nothingBody} />
      </Screen>
    );
  }

  const person = kind === "pay_person";

  /** Back to an empty form, so nothing carries over to the next payee. */
  function startAgain() {
    void draft.clear().then(() => draft.resumeSaving());
    setRecipientText("");
    setAmountText("");
    setRestored(false);
    setName("");
    setSaveContact(false);
    setMessage(null);
    setContactProblem(null);
    setPicked(null);
    setMoreName(false);
    setActive("number");
    setReceiverChoice(null);
  }

  function type(digit: string) {
    setMessage(null);
    if ((active === "amount" || (minimal && step === "amount")) && !ussd) {
      // A pasted "5.000" goes on as 5000; one that can't be read ("12.50") starts again, never as 1250.
      const amountDigits = /^\d*$/.test(amountText) ? amountText : String(readWholeRwf(amountText) ?? "");
      const amountNext = amountText === "" && digit === "0" ? "" : (amountDigits + digit).slice(0, 9);
      setAmountText(amountNext);
      setTypedAmountText(amountNext);
      return;
    }
    setContactProblem(null);
    setPicked(null);
    const next = (recipientText.replace(/\s/g, "") + digit).slice(0, 64);
    setRecipientText(next);
    setTypedNumber(next);
    // A complete local mobile number moves the pad on to the amount.
    if (/^07[2389]\d{7}$/.test(next)) setActive("amount");
  }
  const pickAmount = (value: number) => { setAmountText(String(value)); setMessage(null); setActive("amount"); };
  const erase = (all: boolean) => {
    const cut = (t: string) => (all ? "" : t.trimEnd().slice(0, -1).trimEnd());
    if (active === "amount" || (minimal && step === "amount")) {
      setAmountText(cut(amountText));
      setTypedAmountText(cut(amountText));
    } else {
      setPicked(null);
      setRecipientText(cut(recipientText));
      setTypedNumber(cut(recipientText));
    }
  };

  // Asked again on the tap itself, so an offer still on its way isn't missed. True means
  // "stop here": a split is now on show. A failed check never blocks a payment.
  async function offerAppears(amountMinor: number, recipientMsisdn?: string): Promise<boolean> {
    if (!splitsOn || !offerKey || (offerFor?.key === offerKey && !offerFor.problem)) return false;
    const checked = await fetchSaveOnOffer({ paymentType: kind, amountMinor, sourceAccountId: chosenId ?? undefined, recipientMsisdn }).catch(() => null);
    if (!checked?.ok || !checked.offer) return false;
    setOfferFor({ key: offerKey, offer: checked.offer });
    setSheetFor(offerKey);
    return true;
  }

  // A saved contact is best effort. If it fails, the next screen says so.
  async function keepContact(recipient: { msisdn?: string; merchantCode?: string }): Promise<string | null> {
    if (!saveContact) return null;
    return Promise.resolve(createTrustedRecipient({
      name,
      kind: kind === "pay_person" ? "phone" : "merchant",
      number: recipient.msisdn ? `0${recipient.msisdn.slice(3)}` : (recipient.merchantCode ?? ""),
      trusted: false,
    })).catch(() => m.newPayment.contactSaveFailed);
  }

  /** The server-draft receiver: an own-network number or a merchant code. */
  function readyRecipient(): { ok: true; msisdn?: string; merchantCode?: string } | { ok: false; message: string } {
    if (receiver.kind === "momo") return { ok: true, msisdn: receiver.msisdn };
    if (receiver.kind === "merchant") return { ok: true, merchantCode: receiver.code };
    return { ok: false, message: receiverProblem(receiver) ?? m.newPayment.checkNumber };
  }

  async function submit() {
    if (inFlight.current) return;
    setMessage(null);
    const recipient = readyRecipient();
    if (!recipient.ok) return setMessage(recipient.message);
    const amount = readWholeRwf(amountText);
    if (amount === null) return setMessage(m.common.enterWholeAmount);
    if (!chosenId) return setMessage(m.newPayment.chooseAccount);
    if (saveContact && !name.trim()) return setMessage(m.newPayment.nameToSave);
    // Starts like a phone number but is short: paid as a merchant code only on a second tap.
    if (receiver.kind === "merchant" && receiver.missing && checkedShort !== `${receiver.code}|${amount}`) {
      setCheckedShort(`${receiver.code}|${amount}`);
      return setMessage(`${m.newPayment.checkReceiver} ${m.newPayment.tapAgain(receiver.code)}`);
    }

    inFlight.current = true;
    setSubmitting(true);
    try {
      if (await offerAppears(amount, recipient.msisdn)) return;
      if (offer?.kind === "capacity") return setMessage(m.again.useSplit);
      const key = tracker.keyFor([kind, recipient.msisdn ?? recipient.merchantCode, chosenId, amount].join("|"));
      await draft.persist(tracker.snapshot());
      const result = await createPayIntent({
        paymentType: kind,
        amountMinor: amount,
        idempotencyKey: key,
        recipientName: name.trim() || undefined,
        recipientMsisdn: recipient.msisdn,
        merchantCode: recipient.merchantCode,
        sourceAccountId: chosenId,
      });
      if (!result.ok) return setMessage(serverText(result.message));
      await draft.clear();
      const handOff = fromLink ? "not_opened" : await handOffPayment(result.intent);
      const contactNote = await keepContact(recipient);
      // Nothing left to do or to be told here: Home follows it.
      if (handOff === "opened" && !contactNote) return finishAtHome(result.intent.id);
      router.replace({ pathname: "/pay/[id]", params: { id: result.intent.id, ...(handOff === "unrecorded" ? { dialed: "1" } : {}), ...(contactNote ? { contactNote } : {}) } });
    } catch {
      setMessage(m.again.prepareFailed);
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  // Over eKash, to a wallet or a bank account: the same code the "Use eKash" screen
  // builds, opened in the dialer. There is no server draft for this route, so the
  // payment shows up when the provider's message is recorded. A receiver is never
  // rewritten: anything that isn't a Rwandan mobile is used exactly as an account ID.
  const ekashPhone = receiver.kind === "ekash_wallet" ? receiver.msisdn : null;
  const ekashReceiver = receiver.kind === "ekash_wallet" ? receiver.local : receiver.kind === "ekash_account" ? receiver.account : null;
  const ekashCode = overEkash && ekashReceiver && !overLimit && readWholeRwf(amountText) !== null ? buildEkashCode(ekashReceiver, String(readWholeRwf(amountText))) : null;

  async function openAirtelMenu() {
    if (inFlight.current) return;
    setMessage(null);
    const to = receiver.kind === "ekash_wallet" ? receiver.local : receiver.kind === "ekash_account" ? receiver.account : null;
    const typed = readWholeRwf(amountText);
    if (!to) return setMessage(receiverProblem(receiver) ?? m.newPayment.checkNumber);
    if (overLimit) return setMessage(limitText);
    if (typed === null) return setMessage(m.common.enterWholeAmount);
    if (saveContact && !name.trim()) return setMessage(m.newPayment.nameToSave);
    inFlight.current = true;
    if (saveContact) void createTrustedRecipient({ name, kind: receiver.kind === "ekash_wallet" ? "phone" : "account", number: to, trusted: false });
    const steps = m.newPayment.airtelSteps(to, formatRwf(typed));
    try {
      airtelFor.current = recipientText;
      await Linking.openURL(telHrefForCode(settings.airtel_menu));
      setMessage(steps);
    } catch {
      setMessage(m.newPayment.airtelDialFailed(steps, settings.airtel_menu));
    } finally {
      inFlight.current = false;
    }
  }

  async function sendOverEkash(fromAnotherSource: boolean) {
    if (inFlight.current) return;
    setMessage(null);
    if (!ekashReceiver) return setMessage(receiverProblem(receiver) ?? m.newPayment.checkNumber);
    if (overLimit) return setMessage(limitText);
    if (!ekashCode) return setMessage(m.common.enterWholeAmount);
    if (!ekashCode.ok) return setMessage(serverText(ekashCode.error));
    if (saveContact && !name.trim()) return setMessage(m.newPayment.nameToSave);
    if (fromAnotherSource && seenCode !== ekashCode.display) {
      setSeenCode(ekashCode.display);
      return setMessage(m.newPayment.checkCode(ekashCode.display));
    }
    inFlight.current = true;
    setSubmitting(true);
    if (saveContact) {
      void createTrustedRecipient({ name, kind: ekashPhone ? "phone" : "account", number: ekashReceiver, trusted: false });
    }
    try {
      await Linking.openURL(ekashCode.telHref);
      // Home says what happens next. Sending again takes entering the payment again.
      // Failing to forget the draft must not read as "the dialer didn't open".
      await draft.clear().catch(() => undefined);
      finishAtHome(null);
    } catch {
      setDialled({ code: ekashCode.display, receiver: recipientText });
      setMessage(m.newPayment.ekashDialFailed);
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  async function dialCode() {
    if (!ussd) return;
    if (!ussd.complete) return setMessage(m.receiver.endCode);
    setMessage(null);
    try {
      await Linking.openURL(telHrefForCode(ussd.code));
      finishAtHome(null);
    } catch {
      setMessage(m.newPayment.codeDialFailed);
    }
  }

  async function onSaveCode() {
    if (!ussd) return;
    const result = await saveCode(name, ussd.code);
    if (!result.ok) return setMessage(result.message);
    setCodes(result.codes);
    const saved = result.codes.find((c) => c.code === ussd.code);
    if (saved) setPicked(`code:${saved.id}`);
    setMessage(m.newPayment.codeSaved);
  }

  function send() {
    if (ussd) { void dialCode(); return; }
    if (offer && passedFor !== offerKey) {
      setMessage(null);
      setSheetFor(offerKey);
      return;
    }
    if (airtelMenu) void openAirtelMenu();
    else if (overEkash) void sendOverEkash(fromLink);
    else void submit();
  }

  /** Clears the box the pad is typing into (amount or receiver): tap for one digit, hold for all. */

  // While a code is being typed (a * and no closing # yet), # takes delete's corner on the pad
  // and delete flips up beside the caption above it.
  const typed = recipientText.replace(/\s/g, "");
  const hashKey = (active !== "amount" || !!ussd) && typed.includes("*") && !typed.endsWith("#");
  // Delete is a bin for whatever arrived in one go (a saved person, Contacts, a quick amount, a
  // link, a recovered draft) and a backspace for what was typed, so no filled value is cut short.
  const filledAmount = active === "amount" && amountText !== "" && amountText !== typedAmountDigits;
  const filledNumber = recipientText !== "" && recipientText !== typedNumber && (active !== "amount" || !amountText);
  const bin = draft.restored || filledAmount || filledNumber;
  const binLabel = draft.restored ? undefined : filledAmount ? m.keypad.clearAmount : m.keypad.clearPayment;
  const onBin = draft.restored || !filledAmount ? startAgain : () => setAmountText("");

  const topDelete = hashKey ? (
    <Animated.View entering={StretchInX.duration(260).reduceMotion(ReduceMotion.System)} style={styles.clearAbs}>
      <PaymentClearButton restored={bin} binLabel={binLabel} onBin={onBin} disabled={submitting || saveOnBusy} onDelete={() => erase(false)} onDiscard={startAgain} />
    </Animated.View>
  ) : null;

  const shareableCode = overEkash && dialled && dialled.receiver === recipientText ? dialled.code : null;

  // Start the split: the plan and part 1 (an ordinary draft). Nothing is charged or sent.
  async function onSaveOn() {
    if (inFlight.current) return;
    setMessage(null);
    const recipient = readyRecipient();
    if (!recipient.ok) return setMessage(recipient.message);
    const amount = readWholeRwf(amountText);
    if (amount === null) return setMessage(m.common.enterWholeAmount);
    if (!chosenId) return setMessage(m.newPayment.chooseAccount);
    if (saveContact && !name.trim()) return setMessage(m.newPayment.nameToSave);
    inFlight.current = true;
    setSaveOnBusy(true);
    try {
      const key = tracker.keyFor(["save-on", kind, recipient.msisdn ?? recipient.merchantCode, chosenId, amount].join("|"));
      await draft.persist(tracker.snapshot());
      const result = await startSaveOn({
        paymentType: kind,
        amountMinor: amount,
        idempotencyKey: key,
        recipientName: name.trim() || undefined,
        recipientMsisdn: recipient.msisdn,
        merchantCode: recipient.merchantCode,
        sourceAccountId: chosenId,
      });
      if (!result.ok) return setMessage(serverText(result.message));
      await draft.clear();
      const contactNote = await keepContact(recipient);
      router.replace({ pathname: "/pay/[id]", params: { id: result.intent.id, ...(contactNote ? { contactNote } : {}) } });
    } catch {
      setMessage(m.again.prepareFailed);
    } finally {
      inFlight.current = false;
      setSaveOnBusy(false);
    }
  }

  // A link or a scan can fill these in, so its author chose them, not the payer. While
  // either is still the link's value, one tap only prepares: the code is shown to check
  // first, and dialling takes a second, deliberate tap (the rule "Pay again" follows).
  const linked = posterPrefill(params);
  const linkNumber = (params.saved || params.template ? "" : (params.to ?? linked.merchantCode)) || "";
  const linkName = (params.saved || params.template ? "" : (params.name ?? linked.name)) || "";
  const digits = (t: string) => t.replace(/\D/g, "");
  const fromLink = (!!linkNumber && digits(recipientText) === digits(linkNumber)) || (!!linkName && name.trim() === linkName.trim());

  const amount = readWholeRwf(amountText);
  // What the box can be read as instead, when the same digits allow it.
  const other = (receiver.kind === "merchant" || receiver.kind === "ekash_account") ? receiver.canBe[0] : undefined;
  const note = ussd ? null
    : receiver.kind === "needs_mtn" || receiver.kind === "invalid" && recipientText.trim().length >= 8 && !message ? receiverProblem(receiver)
    : airtelMenu ? m.newPayment.airtelNote
    : null;
  const receiverMessage = message && (message.startsWith(m.newPayment.checkReceiver) || message === receiverProblem(receiver)) ? message : null;
  const saveOnStatus: "checking" | "unavailable" | "off" | "none" | null = offerKey === null || offer ? null
    : offerFor?.key !== offerKey ? "checking"
    : offerFor.problem ? "unavailable"
    : offerFor.off ? "off" : "none";
  // The fee to take off the balance: Save On's total for its transfers while it is offered and
  // not passed over, else what one transfer costs. Unknown stays unknown (shown "before fees").
  const splitFee = offer?.kind === "fee_saving" && passedFor !== offerKey && offer.plannedFeeMinor !== null ? offer.plannedFeeMinor : null;
  const oneFee = singleFee?.feeMinor ?? offer?.singleFeeMinor ?? ekashFee?.feeMinor ?? null;
  const afterFee: AfterFee | null = splitFee !== null ? { minor: BigInt(splitFee), saveOn: true, transfers: offer?.parts.length }
    : oneFee !== null ? { minor: BigInt(oneFee), saveOn: false } : null;

  if (services) {
    return (
      <Screen>
        <ScreenHeader title={m.newPayment.payService} />
        <Button label={m.newPayment.backToSend} variant="secondary" fullWidth onPress={() => setServices(false)} />
        <ServiceTiles />
      </Screen>
    );
  }

  const codeTiles: QuickContact[] = codes.map((c) => ({ key: `code:${c.id}`, kind: "pay_person", name: c.name, number: c.code, trusted: false, isCode: true }));
  const rowContacts = [...codeTiles, ...(ownBanks ?? []), ...(quick ?? [])];
  const pickedCode = codes.find((c) => `code:${c.id}` === picked) ?? null;
  const chosenContact = rowContacts.find((c) => c.key === picked) ?? null;
  // Typing in the number box means a new payee, so the picked tile no longer applies.
  const manual = !chosenContact;
  const showName = !ussd && (moreName || saveContact);

  // Which account pays, under the receiver box rather than inside it: shown only when there
  // is a choice to make or something to fix, so the box itself keeps one size.
  const payerControl = ussd || loading ? null : error ? (
    <Text variant="caption" color="attention" accessibilityRole="alert">{m.newPayment.accountsFailed}</Text>
  ) : accounts && accounts.length === 0 ? (
    <Text variant="caption" color="attention">
      {person ? m.newPayment.needMobileMoney : m.newPayment.needMtn}
    </Text>
  ) : accounts && accounts.length > 1 ? (
    <AccountPicker accounts={accounts} selectedId={chosenId} disabled={submitting} onSelect={(id) => { setAccountId(id); setMessage(null); }} />
  ) : null;

  if (minimal) {
    const query = recipientText.trim().toLowerCase();
    const queryDigits = query.replace(/\D/g, "");
    const matches = rowContacts.filter((c) => !query || c.name.toLowerCase().includes(query) || (!!queryDigits && c.number.replace(/\D/g, "").includes(queryDigits)));
    const usable = ["momo", "ekash_wallet", "merchant", "ekash_account"].includes(receiver.kind);
    const toReceiver = () => { setMessage(null); setStep("receiver"); };
    const toAmount = () => {
      if (!usable) return setMessage(receiver.kind === "empty" ? m.minimal.enterReceiver : receiverProblem(receiver) ?? m.minimal.checkReceiver);
      setMessage(null); setActive("amount"); setStep("amount");
    };
    const scanOn = !!getPayConfigForDisplay()?.scanToPay;
    const sendLabel = airtelMenu ? m.newPayment.openAirtel : (person ? m.newPayment.send : m.newPayment.pay)(amount !== null ? formatRwf(amount) : null);

    if (step === "receiver") {
      const keypadTop = keyboardHeight > 0 ? keyboardHeight : bottomInset;
      return (
        <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={["left", "right"]}>
          <ScreenHeader title="" />
          {/* Back always goes Home: Pay may be the first screen the app opened (nothing behind it),
              or reached through the amount step on the same screen. */}
          <Stack.Screen options={pageHeader({
            headerLeft: () => <Pressable accessibilityRole="button" accessibilityLabel={m.minimal.backHome} onPress={() => { Keyboard.dismiss(); router.navigate("/"); }} style={styles.headerBack}><Feather name="chevron-left" size={24} color={colors.textPrimary} /></Pressable>,
          })} />
          <View style={{ flex: 1 }}>
            {/* Room under the content for the keypad and, once something is typed, Next. */}
            <ScrollView contentContainerStyle={[styles.content, styles.whoContent, { paddingBottom: keypadTop + (query || message ? 96 : 16) }]} keyboardShouldPersistTaps="handled">
              {/* One question, one field, two ways to fill it: nothing else competes for attention. */}
              <Text style={styles.whoTitle} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>{m.minimal.whoTitle}</Text>
              <View>
                <TextInput
                  ref={whoField}
                  // The keypad is part of this page: it opens with it and stays up.
                  autoFocus
                  blurOnSubmit={false}
                  accessibilityLabel={m.newPayment.receiver}
                  // How the number was read is spoken, not shown (same as the Classic card).
                  accessibilityHint={receiverLabel(receiver) ?? undefined}
                  value={recipientText}
                  onChangeText={(t) => { setRecipientText(t); setPicked(null); setContactProblem(null); setMessage(null); }}
                  placeholder={m.minimal.whoPlaceholder}
                  // Always the number keypad: phones, merchant codes and account numbers are digits.
                  keyboardType="phone-pad"
                  placeholderTextColor={colors.placeholder}
                  autoCapitalize="none"
                  autoCorrect={false}
                  maxFontSizeMultiplier={MAX_FONT_SCALE}
                  // The hint names all three kinds, so it is set a little smaller than what is typed.
                  style={[styles.whoInput, !recipientText && styles.whoHint]}
                />
              </View>
              {contactProblem || missingDigitsNote(receiver) || note ? <Text variant="caption" color="attention">{contactProblem ?? missingDigitsNote(receiver) ?? note}</Text> : null}
              {receiver.kind === "ambiguous" ? (
                <View style={{ flexDirection: "row", gap: space[2] }}>
                  {receiver.msisdn ? <View style={{ flex: 1 }}><Button label={m.common.phoneNumber} variant="secondary" fullWidth onPress={() => { setReceiverChoice({ text: recipientText, choice: "phone" }); setMessage(null); }} /></View> : null}
                  <View style={{ flex: 1 }}><Button label={m.common.bankAccount} variant="secondary" fullWidth onPress={() => { setReceiverChoice({ text: recipientText, choice: "account" }); setMessage(null); }} /></View>
                </View>
              ) : null}

              {!query ? (
                <View style={styles.whoWays}>
                  {scanOn ? (
                    <PressableScale accessibilityRole="button" accessibilityLabel={m.minimal.scanLabel} onPress={() => router.push("/scan")} style={styles.whoWay}>
                      <MaterialCommunityIcons name="qrcode-scan" size={18} color={colors.textPrimary} />
                      <Text variant="label">{m.minimal.scanQr}</Text>
                    </PressableScale>
                  ) : null}
                  <ContactPickButton
                    quiet
                    pick={() => pickPhoneContact(undefined, { accounts: true })}
                    onPicked={(c) => {
                      setRecipientText(c.number); setPicked(null);
                      if (c.name) setName(c.name);
                      setContactProblem(null); setMessage(null); setActive("amount"); setStep("amount");
                    }}
                    onProblem={setContactProblem}
                  />
                </View>
              ) : null}

              {matches.length ? (
                <View>
                  <Text variant="caption" color="textMuted" style={styles.whoLabel}>{query ? m.minimal.matches : m.minimal.recent}</Text>
                  {/* Four rows show; the rest scroll inside this window, above the keypad. */}
                  <ScrollView style={[styles.whoList, { maxHeight: WHO_ROWS * WHO_ROW }]} nestedScrollEnabled keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={matches.length > WHO_ROWS} testID="who-recent">
                  {matches.map((c) => (
                    <PressableScale key={c.key} accessibilityRole="button" accessibilityLabel={m.minimal.payName(c.name)} onPress={() => choose(c)} style={styles.whoRow}>
                      {c.ownBank ? <WalletLogo provider="bank" name={c.name} size={40} /> : <View style={styles.avatar}><Text variant="label">{initialsOf(c.name)}</Text></View>}
                      <View style={{ flex: 1 }}>
                        <Text variant="bodyStrong" numberOfLines={1}>{c.name}</Text>
                        {c.name !== c.number ? <Text variant="caption" color="textMuted" numberOfLines={1}>{c.kind === "pay_merchant" ? m.minimal.merchantNumber(c.number) : c.number}</Text> : null}
                      </View>
                    </PressableScale>
                  ))}
                  </ScrollView>
                </View>
              ) : null}
              {getPayConfigForDisplay()?.ussdDirectory && !query ? (
                <PressableScale accessibilityRole="link" onPress={() => router.push("/my-banks")} style={styles.whoLink}>
                  <Text variant="caption" color="textMuted">{m.minimal.ownBank}</Text>
                </PressableScale>
              ) : null}
              {/* No partner spot here: the keypad is always up and would cover it. */}
            </ScrollView>
            {/* Next only once something is typed: picking from the list or contacts goes straight on. */}
            {/* Pinned to the top of the keypad: it may sit over the list, never under the keypad. */}
            {query || message ? (
              <View style={[styles.whoFooter, { bottom: keypadTop }]} testID="who-next">
                {message ? <Text variant="label" color="attention" accessibilityRole="alert" style={styles.center}>{message}</Text> : null}
                {ussd ? <Button label={m.newPayment.dialCode} fullWidth loading={submitting} disabled={!ussd.complete} onPress={send} />
                  : <Button label={m.minimal.next} fullWidth disabled={!usable} onPress={toAmount} />}
              </View>
            ) : null}
          </View>
        </SafeAreaView>
      );
    }

    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={["left", "right", "bottom"]}>
        <ScreenHeader title={person ? m.newPayment.sendTitle : m.newPayment.merchantTitle} />
        <Stack.Screen options={pageHeader({
          gestureEnabled: false,
          // The balance takes the title's place; the title comes back while it isn't known.
          headerTitle: () => <BalanceIsland accountId={chosenId} fallback={<Text variant="bodyStrong">{person ? m.newPayment.sendTitle : m.newPayment.merchantTitle}</Text>} />,
          headerLeft: () => <Pressable accessibilityRole="button" accessibilityLabel={m.minimal.backToWho} onPress={toReceiver} style={styles.headerBack}><Feather name="chevron-left" size={24} color={colors.textPrimary} /></Pressable>,
        })} />
        <ScrollView contentContainerStyle={[styles.content, styles.amountContent]}>
          <View style={styles.amountStep}>
            <PressableScale accessibilityRole="button" accessibilityLabel={m.minimal.toChange(name.trim() || recipientText)} onPress={toReceiver} style={styles.toChip}>
              <View style={styles.avatarSmall}><Text variant="caption">{initialsOf(name.trim() || recipientText)}</Text></View>
              <Text variant="label" numberOfLines={1} style={{ flexShrink: 1 }}>{name.trim() || recipientText}</Text>
              <Feather name="edit-2" size={14} color={colors.textMuted} />
            </PressableScale>
            <View style={styles.bigAmountLine} accessible accessibilityLabel={m.minimal.amountLabel(amount !== null ? formatRwf(amount) : null)}>
              <Text variant="heading" color={amountText ? "textPrimary" : "textMuted"}>RWF</Text>
              <Text maxFontSizeMultiplier={MAX_FONT_SCALE} adjustsFontSizeToFit numberOfLines={1} style={[styles.bigAmount, !amountText && { color: colors.placeholder }]}>
                {amount !== null ? localizeAmount(amount.toLocaleString("en-US")) : "0"}
              </Text>
              <BlinkingCursor height={40} />
            </View>
            {loading ? <Text variant="caption" color="textMuted">{m.minimal.loadingAccounts}</Text>
              : accounts && accounts.length === 0 ? <Text variant="caption" color="attention" style={styles.center}>{person ? m.newPayment.needMobileMoney : m.newPayment.needMtn}</Text>
              : accounts ? <AccountPicker accounts={accounts} selectedId={chosenId} disabled={submitting} onSelect={(id) => { setAccountId(id); setMessage(null); }} /> : null}
            {/* What stays once this payment and its fee go: the fee Save On would charge
                unless one transfer was chosen, else the single-transfer fee. */}
            <AfterSendingCard accountId={chosenId} amount={amount} fee={afterFee} />
          </View>
        </ScrollView>
        <View style={[styles.footer, styles.amountFooter]} testID="pay-footer">
          {overLimit ? <Text variant="label" color="attention" style={styles.center}>{limitText}</Text> : null}
          {draft.notice ? <Text variant="caption" color="attention" accessibilityRole="alert">{draft.notice}</Text> : null}
          {message && !(offer && sheetFor === offerKey) ? <Text variant="label" color="attention" accessibilityRole="alert" style={styles.center}>{message}</Text> : null}
          <SaveOnLine offer={offer} status={saveOnStatus} amount={typedAmount !== null ? formatRwf(typedAmount) : ""} disabled={submitting || saveOnBusy}
            onOpen={() => { setMessage(null); setSheetFor(offerKey); }}
            onSettings={() => router.push("/save-on")} onRetry={() => { setOfferFor(null); setOfferRevision(v => v + 1); }} />
          <AmountPresets amount={amount} disabled={submitting || saveOnBusy} onPick={pickAmount} />
          {/* Send sits above the keypad, where the thumb ends after the last digit. */}
          <Button label={sendLabel} fullWidth loading={submitting} disabled={amount === null || saveOnBusy || (!overEkash && (!accounts || accounts.length === 0))} onPress={send} />
          <Keypad onDigit={type} onDelete={() => erase(false)} onClear={() => erase(true)} disabled={submitting} />
        </View>
        {offer ? (
          <MinimalSaveOnSheet offer={offer} visible={sheetFor === offerKey} busy={saveOnBusy} problem={message} onAccept={onSaveOn}
            onSendOne={offer.kind === "fee_saving" ? () => { setPassedFor(offerKey); setSheetFor(null); void submit(); } : undefined}
            onClose={() => setSheetFor(null)} onLearnMore={() => { setSheetFor(null); router.push("/save-on"); }} />
        ) : null}
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={["left", "right", "bottom"]}>
      <ScreenHeader title={person ? m.newPayment.sendTitle : m.newPayment.merchantTitle} />
      <Stack.Screen options={pageHeader({ headerRight: () => <Pressable accessibilityRole="button" accessibilityLabel={m.newPayment.moreWays} disabled={submitting} onPress={() => router.push("/pay-sheet")} style={styles.headerMore}><Feather name="more-horizontal" size={22} color={colors.textPrimary}/></Pressable> })} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={keyboardBehavior} keyboardVerticalOffset={96}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {missingDraftAccount ? <Text color="attention" accessibilityRole="alert">{m.newPayment.accountGone}</Text> : null}
          {/* The Express suggestion, only on an untouched form, as a pop-up just below the receiver box;
              one card at a time, so a partner offer waits. */}
          {!submitting && !recipientText && !amountText ? <PayPromptCard config={getPayConfigForDisplay() ?? {}} anchor={receiverBox} /> : null}
          <PartnerPlacement slot="top" id={person ? "pay-person" : "pay-merchant"} paused={submitting || recipientText.length > 0 || amountText.length > 0} blockedBy={payPrompt.decision === "shown" ? "app_experience_pay_prompt" : null} />



          {/* Express: the recorded balance of the paying account, one small line above the receiver box. */}
          <PayingBalanceLine accountId={chosenId} />
          <View ref={receiverBox} collapsable={false}>
          <ReceiverField
              appearance="spotlight"
              label={m.newPayment.receiver}
              value={recipientText}
              onChangeText={(t) => {
                setRecipientText(t);
                setTypedNumber(t);
                setPicked(null);
                setContactProblem(null);
                setMessage(null);
              }}
              onFocus={() => setActive("number")}
              onPressIn={() => setActive("number")}
              active={active === "number"}
              error={contactProblem ?? undefined}
              placeholder={m.newPayment.placeholder}
              keyboardType="phone-pad"
              showSoftInputOnFocus={false}
              autoCapitalize="none"
              autoCorrect={false}
              editable={!submitting}
              detected={receiverLabel(receiver)}
              hint={missingDigitsNote(receiver) ?? undefined}
              changeLabel={other === "account" ? m.newPayment.isBank : other === "merchant" ? m.newPayment.isMerchant : undefined}
              onChange={other ? () => { setReceiverChoice({ text: recipientText, choice: other }); setMessage(null); } : undefined}
              accessory={ussd ? undefined :
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={m.newPayment.addName}
                  accessibilityState={{ expanded: showName }}
                  disabled={submitting}
                  hitSlop={6}
                  onPress={() => {
                    // Closes again only while there is no unsaved choice to hide.
                    const close = showName && !saveContact;
                    setMoreName(!close);
                    setActive(close ? "amount" : null);
                  }}
                  style={[styles.nameButton, showName && styles.nameButtonOn]}
                >
                  <Feather name="user-plus" size={15} color={showName ? colors.onSolid : colors.accent} />
                </Pressable>
              }
              trailing={
                <ContactPickButton
                  inverse
                  disabled={submitting}
                  small
                  pick={() => pickPhoneContact(undefined, { accounts: true })}
                  onPicked={(c) => {
                    setRecipientText(c.number);
                    setPicked(null);
                    // The saved name fills in, and can still be changed before paying.
                    if (c.name) setName(c.name);
                    setSaveContact(false);
                    setContactProblem(null);
                    setMessage(null);
                    setActive("amount");
                  }}
                  onProblem={setContactProblem}
                />
              }
            />
          </View>
          <QuickRow
            appearance="chips"
            disabled={submitting}
            contacts={rowContacts}
            selectedKey={picked}
            onSelect={(c) => (!submitting ? choose(c) : undefined)}
            first={{
              label: m.newPayment.newTile,
              accessibilityLabel: m.newPayment.newLabel,
              selected: manual,
              // Tapped again while typing a new number, it must not wipe what was typed.
              onPress: () => (chosenContact ? startAgain() : setActive("number")),
            }}
          />
          {payerControl}

          {receiverMessage ? (
            <Text variant="label" color="attention" accessibilityRole="alert" style={styles.center}>
              {receiverMessage}
            </Text>
          ) : null}
          {note ? (
            <Text variant="caption" color={receiver.kind === "needs_mtn" || receiver.kind === "invalid" ? "attention" : "textSecondary"} style={styles.center} accessibilityLiveRegion="polite">
              {note}
            </Text>
          ) : null}
          {receiver.kind === "ambiguous" ? (
            <View style={{ gap: space[2], alignItems: "center" }}>
              <Text variant="label" color="textSecondary" style={styles.center}>{m.newPayment.ambiguousQuestion}</Text>
              <View style={{ flexDirection: "row", gap: space[2], alignSelf: "stretch" }}>
                {receiver.msisdn ? <View style={{ flex: 1 }}><Button label={m.common.phoneNumber} variant="secondary" fullWidth onPress={() => { setReceiverChoice({ text: recipientText, choice: "phone" }); setMessage(null); }} /></View> : null}
                <View style={{ flex: 1 }}><Button label={m.common.bankAccount} variant="secondary" fullWidth onPress={() => { setReceiverChoice({ text: recipientText, choice: "account" }); setMessage(null); }} /></View>
              </View>
            </View>
          ) : null}
          {overLimit ? (
            <Text variant="label" color="attention" style={styles.center} accessibilityRole="alert">
              {limitText}
            </Text>
          ) : null}

          {showName ? (
            <TextField
              compact
              label={m.common.nameOptional}
              value={name}
              onChangeText={setName}
              onFocus={() => setActive(null)}
              // Done with the name: the amount and the dial pad come back.
              onBlur={() => setActive((current) => current ?? "amount")}
              autoFocus={moreName && !name}
              placeholder={m.common.nameOptional}
              editable={!submitting}
              trailing={<SaveContactToggle value={saveContact} onChange={setSaveContact} />}
              help={saveContact ? m.newPayment.willBeSaved : undefined}
            />
          ) : null}
          {showName && (receiver.kind === "momo" || receiver.kind === "ekash_wallet") ? (
            <Button
              label={m.newPayment.addToPhone}
              variant="ghost"
              size="sm"
              loading={contactBusy}
              onPress={async () => {
                setContactBusy(true);
                const added = await savePhoneContact(name, recipientText);
                setContactBusy(false);
                if (!added.ok) setContactProblem(added.message);
              }}
            />
          ) : null}

          {ussd?.complete ? (
            <View style={styles.codeCard}>
              <TextField
                compact
                label={m.newPayment.nameCode}
                value={name}
                onChangeText={setName}
                onFocus={() => setActive(null)}
                onBlur={() => setActive((current) => current ?? "number")}
                placeholder={m.newPayment.codeExample}
              />
              <View style={styles.codeActions}>
                <Button label={pickedCode ? m.newPayment.updateCode : m.newPayment.saveCode} size="sm" onPress={() => void onSaveCode()} />
                <Button
                  label={m.newPayment.addToPhone}
                  variant="ghost"
                  size="sm"
                  loading={contactBusy}
                  onPress={async () => {
                    if (!name.trim()) return setMessage(m.newPayment.nameCodeFirst);
                    setContactBusy(true);
                    const added = await saveCodeAsPhoneContact(name, ussd.code);
                    setContactBusy(false);
                    if (!added.ok) setContactProblem(added.message);
                  }}
                />
              </View>
            </View>
          ) : null}
          {pickedCode ? (
            <Button label={m.newPayment.removeCode} variant="ghost" size="sm" onPress={async () => { setCodes(await removeCode(pickedCode.id)); startAgain(); }} />
          ) : null}



          {/* Sponsored, below the form; rotation pauses while the form is in use. */}
          <PartnerPlacement slot="bottom" id={person ? "pay-person" : "pay-merchant"} paused={submitting || recipientText.length > 0 || amountText.length > 0} />
        </ScrollView>

        <View style={styles.footer} testID="pay-footer">
          {offer ? <SaveOnBanner offer={offer} onOpen={() => { setMessage(null); setSheetFor(offerKey); }} /> : null}
          {saveOnStatus ? <SaveOnStatusRow status={saveOnStatus} amount={formatRwf(typedAmount!)} disabled={submitting || saveOnBusy}
            onSettings={() => router.push("/save-on")} onRetry={() => { setOfferFor(null); setOfferRevision(v => v + 1); }} /> : null}
          {/* Pinned above the pad, so the amount is always in view while dialling. It steps
              aside only while the phone's own keyboard is up for the name. */}
          {active ? (
            <>
            {ussd ? <View style={styles.captionRow}><Text variant="caption" color="textMuted" style={styles.center}>{m.newPayment.dialAny}</Text>{topDelete}</View> : null}
            {ussd ? null : <Pressable onPress={() => setActive("amount")} accessible={false} style={styles.amountBlock}>
              <View style={styles.captionRow}>
                <Text variant="caption" color="textMuted">{m.newPayment.enterAmount}</Text>
                {topDelete}
              </View>
              <View style={styles.amountLine}>
                <Text variant="heading" color={amountText ? "textPrimary" : "textMuted"}>RWF</Text>
                <TextInput
                  ref={amountBox}
                  accessibilityLabel={m.common.amountRwf}
                  showSoftInputOnFocus={false}
                  caretHidden={false}
                  cursorColor={colors.accent}
                  selectionColor={colors.accent}
                  selection={typesAmount ? { start: amountText.length, end: amountText.length } : undefined}
                  maxFontSizeMultiplier={MAX_FONT_SCALE}
                  value={amountText}
                  onChangeText={(t) => { setAmountText(t); setTypedAmountText(t); }}
                  onFocus={() => setActive("amount")}
                  onPressIn={() => setActive("amount")}
                  placeholder="0"
                  placeholderTextColor={colors.placeholder}
                  keyboardType="number-pad"
                  editable={!submitting}
                  style={[styles.amountInput, { width: Math.min(amountWidth(amountText, fontScale), Math.max(120, width - 110)), height: Math.ceil(64 * Math.min(fontScale, MAX_FONT_SCALE)) }]}
                />
              </View>
            </Pressable>}

              {active === "amount" && !ussd ? <AmountPresets amount={amount} disabled={submitting} onPick={pickAmount} /> : null}
              <Keypad onDigit={type} onDelete={() => erase(false)} onClear={() => erase(true)} disabled={submitting || saveOnBusy} symbols symbolsDisabled={active === "amount" && !ussd} hashKey={hashKey} restored={bin} binLabel={binLabel} onBin={onBin} onDiscard={startAgain} />
            </>
          ) : null}
          {draft.notice ? <Text variant="caption" color="attention" accessibilityRole="alert">{draft.notice}</Text> : null}
          {message && !receiverMessage && !(offer && sheetFor === offerKey) ? (
            <Text variant="label" color="attention" accessibilityRole="alert" style={styles.center}>
              {message}
            </Text>
          ) : null}
          {shareableCode ? (
            <Pressable accessibilityRole="button" accessibilityLabel={m.common.shareOrCopyCode} onPress={() => void Share.share({ message: ekashShareText(shareableCode, "") }).catch(() => undefined)} style={styles.share}>
              <Text variant="label" color="accent">{m.common.shareOrCopyCode}</Text>
            </Pressable>
          ) : null}
          <View style={styles.actions}>
            <View style={{ flex: 1 }}>
              <Button
                label={ussd ? m.newPayment.dialCode : airtelMenu ? m.newPayment.openAirtel : (person ? m.newPayment.send : m.newPayment.pay)(amount !== null ? formatRwf(amount) : null)}
                fullWidth
                loading={submitting}
                disabled={saveOnBusy || (ussd ? !ussd.complete : !overEkash && (!accounts || accounts.length === 0))}
                onPress={send}
              />
            </View>
            {/* A shortcut to the scanner, where it is switched on. It never sends the form. */}
            {getPayConfigForDisplay()?.scanToPay ? (
              <Pressable accessibilityRole="button" accessibilityLabel={m.newPayment.scan} disabled={submitting} onPress={() => router.push("/scan")} style={({ pressed }) => [styles.scan, pressed && { opacity: 0.7 }]}>
                <MaterialCommunityIcons name="qrcode-scan" size={24} color={colors.accent} />
              </Pressable>
            ) : null}
          </View>
        </View>
      </KeyboardAvoidingView>
      {offer ? (
        <SaveOnSheet
          offer={offer}
          visible={sheetFor === offerKey}
          busy={saveOnBusy}
          problem={message}
          onAccept={onSaveOn}
          onSendOne={offer.kind === "fee_saving" ? () => { setPassedFor(offerKey); setSheetFor(null); void submit(); } : undefined}
          onClose={() => setSheetFor(null)}
          onLearnMore={() => { setSheetFor(null); router.push("/save-on"); }}
        />
      ) : null}
    </SafeAreaView>
  );
}

/** Minimal who to pay: Recent shows this many rows of this height, then scrolls inside. */
const WHO_ROWS = 4;
const WHO_ROW = 56;

const useStyles = makeStyles((colors) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.surface },
  content: { paddingHorizontal: 20, paddingVertical: 6, gap: 8, width: "100%", maxWidth: 480, alignSelf: "center" },
  whoFooter: { position: "absolute", left: 0, right: 0, paddingHorizontal: 20, paddingVertical: 10, gap: 6, backgroundColor: colors.background },
  footer: { paddingHorizontal: 20, paddingTop: 6, paddingBottom: 8, gap: 6, width: "100%", maxWidth: 480, alignSelf: "center", borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.borderSubtle, backgroundColor: colors.surface },
  center: { textAlign: "center" },
  nameButton: { width: 44, height: 44, borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: colors.accentBg },
  headerMore: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  nameButtonOn: { backgroundColor: colors.accentSolid },
  share: { minHeight: 32, alignItems: "center", justifyContent: "center" },
  actions: { flexDirection: "row", alignItems: "center", gap: 10 },
  codeCard: { gap: 8, padding: 12, borderRadius: 16, backgroundColor: colors.background },
  codeActions: { flexDirection: "row", alignItems: "center", gap: 8 },
  scan: { width: 52, height: 52, borderRadius: 999, alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderColor: colors.accent, backgroundColor: colors.accentBg },
  captionRow: { width: "100%", minHeight: 44, alignItems: "center", justifyContent: "center" },
  clearAbs: { position: "absolute", right: 0, top: 0 },
  amountBlock: { alignItems: "center" },
  amountLine: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  amountInput: { padding: 0, flexShrink: 1, height: 64, textAlign: "left", fontSize: 42, fontFamily: fonts.semibold, color: colors.textPrimary },
  // Minimal mode's steps.
  whoContent: { gap: 16, paddingTop: 4 },
  whoTitle: { fontSize: 30, lineHeight: 36, fontFamily: fonts.semibold, color: colors.textPrimary, letterSpacing: -0.4 },
  whoHint: { fontSize: 19 },
  whoInput: { minHeight: 56, fontSize: 22, fontFamily: fonts.medium, color: colors.textPrimary, borderBottomWidth: 1.5, borderBottomColor: colors.textPrimary, paddingVertical: 8 },
  whoWays: { flexDirection: "row", gap: 10 },
  whoWay: { flex: 1, minHeight: 50, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 16, borderWidth: 1, borderColor: colors.borderStrong },
  whoLabel: { marginBottom: 6 },
  whoList: { borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.borderStrong, paddingHorizontal: 12 },
  whoRow: { flexDirection: "row", alignItems: "center", gap: 12, height: WHO_ROW },
  whoLink: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
  personRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 60 },
  avatar: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center", backgroundColor: colors.accentBg },
  avatarSmall: { width: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface },
  amountContent: { flexGrow: 1, justifyContent: "center" },
  amountStep: { alignItems: "center", gap: 14 },
  toChip: { flexDirection: "row", alignItems: "center", gap: 8, maxWidth: "100%", paddingLeft: 5, paddingRight: 14, minHeight: 38, borderRadius: 999, backgroundColor: colors.accentBg },
  amountFooter: { borderTopWidth: 0, gap: 10 },
  bigAmountLine: { flexDirection: "row", alignItems: "baseline", justifyContent: "center", gap: 8, minHeight: 76 },
  bigAmount: { fontSize: 60, lineHeight: 72, fontFamily: fonts.semibold, color: colors.textPrimary, flexShrink: 1 },
  headerBack: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
}));

/** Up to two initials for a person or shop; digits only (a number or code) give "#". */
function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter((w) => /[a-z]/i.test(w));
  return words.length ? words.slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") : "#";
}
