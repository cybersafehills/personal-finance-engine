import * as Linking from "expo-linking";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { AppState, Share, View } from "react-native";

import { fetchPayIntent, recordPayHandoff, settlePayIntent } from "@/api/mobile-api";
import { Badge, Button, Card, EmptyState, Screen, ScreenHeader, Text } from "@/components/ds";
import { closedNotice, PAY_COPY, stateLabel } from "@/features/pay/messages";
import { DialCode, Payee, SafetyNote, StepTrail } from "@/features/pay/FlowParts";
import { PaymentStatus } from "@/features/pay/PaymentStatus";
import { useFinishAtHome } from "@/features/pay/payment-update";
import { SuccessSheet } from "@/features/pay/SuccessSheet";
import { SaveOnPlanPanel } from "@/features/save-on/SaveOnPlanPanel";
import { useMinimalMode } from "@/features/app-experience/MinimalTheme";
import { formatLocalMsisdn } from "@/features/pay/target";
import { PhotoShareControl, photoShareStatus } from "@/features/transfer-photos/PhotoShareControl";
import { isStale, payPhase, POLL_MS, STALE_AFTER_MS } from "@/features/pay/status";
import type { PayIntent, PhotoShare } from "@/features/pay/types";
import { useQuery } from "@/hooks/useQuery";
import { formatMoney, formatRwf } from "@/lib/money";
import { space } from "@/theme/tokens";
import { getMessages, useMessages } from "@/i18n/messages";
import { serverText } from "@/features/pay/server-text";

type Handoff = Parameters<typeof recordPayHandoff>[1];

/** The number the payment goes to, in full when the server sends it: the payer needs to see who they are paying. */
const recipientNumber = (intent: PayIntent) =>
  intent.recipientMsisdn ? formatLocalMsisdn(intent.recipientMsisdn) : intent.recipientMasked;

const amountText = (intent: PayIntent) =>
  intent.currency === "RWF"
    ? formatRwf(intent.amountMinor)
    : intent.currency === "EUR" || intent.currency === "USD"
      ? formatMoney(BigInt(Math.round(intent.amountMinor)), intent.currency)
      : `${intent.amountMinor} ${intent.currency}`;

// Review a prepared payment, open your phone's dialer with the code, then watch the
// result. OneLedger shows the code the server built from the published directory;
// you authorise it with your provider, on your own phone. Opening the dialer is only
// a hand-off: the screen shows a spinner until the provider's message confirms the
// payment (a blue tick) or it fails (a red cross), and never claims success before.
export default function PayReview() {
  const m = useMessages().pay;
  const { id, dialed, contactNote, meterNote } = useLocalSearchParams<{ id: string; dialed?: string; contactNote?: string; meterNote?: string }>();
  const minimal = useMinimalMode();
  const finishAtHome = useFinishAtHome();
  const load = useCallback(() => fetchPayIntent(id), [id]);
  const { data, loading, refresh } = useQuery(load);

  const [latest, setLatest] = useState<PayIntent | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [settleError, setSettleError] = useState<string | null>(null);
  const [openedFor, setOpenedFor] = useState<string | null>(null);
  // The photo choice belongs to one draft: another payment starts off again.
  const [shareFor, setShareFor] = useState<string | null>(null);

  const intent = latest ?? (data?.ok ? data.intent : null);
  const [latestShare, setLatestShare] = useState<PhotoShare | null>(null);
  const photoShare = latestShare ?? (data?.ok ? (data.photoShare ?? null) : null);
  const phase = intent ? payPhase(intent.state) : null;

  // While it waits, ask the server every few seconds (when the app is in front),
  // so the mark flips by itself even if nothing else prompts a refresh.
  useEffect(() => {
    if (phase !== "waiting") return;
    let active = true;
    const tick = async () => {
      // Skip while the app is in the background (the next tick after it returns catches up).
      if (AppState.currentState === "background" || AppState.currentState === "inactive") return;
      setNow(Date.now());
      try {
        const result = await fetchPayIntent(id);
        if (active && result.ok) setLatest(result.intent);
      } catch {
        if (active) setNote(getMessages().pay.review.refreshFailed);
      }
    };
    const timer = setInterval(tick, POLL_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [phase, id]);

  if (!intent) {
    return (
      <Screen>
        {loading && !data ? (
          <Text variant="label" color="textMuted">
            {m.common.loading}
          </Text>
        ) : (
          <EmptyState
            title={data && !data.ok ? data.message : m.review.notFound}
            action={
              data && !data.ok && data.reason === "not_found" ? undefined : (
                <Button label={m.common.tryAgain} variant="secondary" onPress={refresh} />
              )
            }
          />
        )}
      </Screen>
    );
  }

  const instruction = intent.instruction;
  const recipient = intent.recipientName ?? (intent.merchantCode ? m.review.merchantName(intent.merchantCode) : intent.meterNumber ? m.review.meterName(intent.meterNumber) : intent.billingReference ? m.review.customerNumber(intent.billingReference) : null);

  const offerShare = photoShare?.canShare === true;
  const sharing = offerShare && shareFor === intent.id;

  async function report(body: Handoff, keepNote?: string) {
    // The choice travels with the hand-off, and only when the control was shown.
    const result = await recordPayHandoff(intent!.id, offerShare ? { ...body, shareProfilePhoto: sharing } : body);
    if (result.ok) {
      setLatest(result.intent);
      if (result.photoShare) setLatestShare(result.photoShare);
      setNow(Date.now());
      // A failure the user must see (the dialer didn't open) outranks the generic line.
      setNote(keepNote ?? null);
    } else {
      setNote(m.review.recordFailed);
    }
    return result.ok;
  }

  async function onShare() {
    if (!instruction?.ok || busy) return;
    setBusy(true);
    setNote(null);
    try {
      const result = await Share.share({ message: instruction.display });
      // On iPhone only a completed share counts (a dismissed sheet is reported).
      // Android always reports "shared", so there a dismissed sheet is recorded
      // too: the web records a copy click the same way, and a hand-off is only
      // ever "awaiting verification", never a claim that anything was paid.
      if (result.action === Share.sharedAction) await report({ method: "copy", outcome: "copied" });
    } catch {
      setNote(m.review.shareFailed);
    } finally {
      setBusy(false);
    }
  }

  // Only ever on an explicit tap, never automatically. iOS shows its own
  // "Call?" confirmation for the USSD code.
  async function onDial() {
    if (!instruction?.ok || busy || intent!.state === "draft" && (openedFor === intent!.id || dialed === "1")) return;
    setBusy(true);
    setNote(null);
    let opened = false;
    try {
      await Linking.openURL(instruction.telHref);
      opened = true;
      setOpenedFor(intent!.id);
      const recorded = await report({ method: "dialer", outcome: "dialer_opened" });
      // A Save On plan has its next part here, so it stays; any other payment is followed on Home.
      if (recorded && !intent!.splitPlanId) finishAtHome(intent!.id);
    } catch {
      if (opened) setNote(m.review.dialerOpenedUnrecorded);
      else {
        try { await report({ method: "dialer", outcome: "dialer_unsupported" }, PAY_COPY.dialerFailed); }
        catch { setNote(PAY_COPY.dialerFailed); }
      }
    } finally {
      setBusy(false);
    }
  }

  async function settle(outcome: "sent" | "failed") {
    if (busy) return;
    setBusy(true);
    setSettleError(null);
    try {
      const result = await settlePayIntent(intent!.id, outcome);
      if (result.ok) setLatest(result.intent);
      else setSettleError(serverText(result.message));
    } catch {
      setSettleError(m.review.settleFailed);
    } finally { setBusy(false); }
  }

  // A payment that is one part of a Save On plan also shows the whole plan.
  const panel = intent.splitPlanId ? (
    <SaveOnPlanPanel planId={intent.splitPlanId} currentIntentId={intent.id} refreshKey={intent.state} compact={minimal} />
  ) : null;

  // Who and how much, in one card: the two things worth checking.
  const merchant = !!intent.merchantCode;
  const bill = intent.paymentType === "pay_bill" || intent.paymentType === "buy_electricity";
  const number = [recipientNumber(intent), intent.merchantCode ? m.review.code(intent.merchantCode) : null, intent.meterNumber ? m.review.meterName(intent.meterNumber) : null, intent.billingReference ? m.review.customerNumber(intent.billingReference) : null].filter(Boolean).join(" · ");
  const fallbackName = merchant ? m.review.merchant : intent.paymentType === "buy_airtime" ? m.review.airtime : intent.paymentType === "buy_electricity" ? m.review.electricity : intent.paymentType === "pay_bill" ? m.review.bill : m.review.recipient;
  const summary = (
    <Card style={{ gap: space[3], paddingVertical: space[4] }}>
      <Payee name={intent.recipientName ?? fallbackName} detail={number} merchant={merchant} bill={bill} />
      <Text variant="hero" tabular adjustsFontSizeToFit numberOfLines={1}>
        {amountText(intent)}
      </Text>
      {/* Every state is labelled; your own confirmation never reads as the provider's. */}
      <Badge variant="neutral">{stateLabel(intent.state, { verified: intent.verified, manuallyConfirmed: !intent.verified })}</Badge>
      {photoShare ? (
        <Text variant="caption" color="textMuted">
          {m.review.requestFrom(photoShare.requestedBy)}
        </Text>
      ) : null}
      {photoShareStatus(photoShare) ? (
        <Text variant="caption" color="textSecondary">
          {photoShareStatus(photoShare)}
        </Text>
      ) : null}
    </Card>
  );

  const codeBox = (code: string) => <DialCode code={code} />;

  // It went through: the pop-up over the screen.
  if (phase === "success") {
    return (
      <Screen>
        <ScreenHeader title={m.review.statusTitle} />
        {summary}
        <SuccessSheet intent={intent} amount={amountText(intent)} recipient={recipient} number={recipientNumber(intent) ?? null} onDone={() => router.back()}>
          {panel}
        </SuccessSheet>
      </Screen>
    );
  }

  // Only a draft may be dialled from here. The server sends the code in every state,
  // so offering it for a payment that needs reconciliation (or was cancelled) could
  // get the same money sent twice.
  if (!phase && intent.state !== "draft") {
    return (
      <Screen>
        <ScreenHeader title={m.review.statusTitle} />
        {summary}
        {panel}
        <Card style={{ gap: space[2] }}>
          <Text variant="label" color="textSecondary">
            {closedNotice(intent.state)}
          </Text>
        </Card>
        <Button label={m.common.done} fullWidth onPress={() => router.back()} />
      </Screen>
    );
  }

  // The live result, once the payment has been handed off.
  if (phase) {
    const stale = phase === "waiting" && isStale(intent.updatedAt, now);
    return (
      <Screen>
        <ScreenHeader title={m.review.statusTitle} />
        {phase === "waiting" ? <StepTrail current={3} /> : null}
        {summary}
        {panel}
        <Card>
          <PaymentStatus phase={phase} intent={intent} amountLabel={amountText(intent)} recipient={recipient} />
        </Card>

        {phase === "waiting" ? (
          <>
            {stale ? (
              <Card style={{ gap: space[2] }}>
                <Text variant="bodyStrong">{m.review.stillWaiting}</Text>
                <Text variant="label" color="textSecondary">
                  {m.review.stillWaitingBody}
                </Text>
                <Button label={m.review.sentIt} fullWidth loading={busy} onPress={() => settle("sent")} />
                <Button label={m.review.didNotGo} variant="secondary" fullWidth disabled={busy} onPress={() => settle("failed")} />
                {settleError ? (
                  <Text variant="caption" color="attention" accessibilityRole="alert">
                    {settleError}
                  </Text>
                ) : null}
              </Card>
            ) : (
              <Text variant="caption" color="textMuted" style={{ textAlign: "center" }}>
                {m.review.staleSoon(Math.round(STALE_AFTER_MS / 1000))}
              </Text>
            )}
            {instruction?.ok ? (
              <>
                {codeBox(instruction.display)}
                <Button label={m.review.openAgain} variant="secondary" fullWidth disabled={busy} onPress={onDial} />
                <Button label={m.common.shareOrCopyCode} variant="ghost" fullWidth disabled={busy} onPress={onShare} />
              </>
            ) : null}
          </>
        ) : (
          <View style={{ gap: space[2] }}>
            <Button label={m.common.done} fullWidth onPress={() => router.back()} />
            {phase === "failure" ? (
              <Button label={m.common.tryAgain} variant="secondary" fullWidth onPress={() => router.replace("/pay-sheet")} />
            ) : null}
          </View>
        )}
        {note ? (
          <Text variant="label" color="textSecondary" accessibilityLiveRegion="polite">
            {note}
          </Text>
        ) : null}
      </Screen>
    );
  }

  // Minimal: who, how much, one button. The warnings that protect the money all stay.
  if (minimal) {
    const ready = instruction?.ok ? instruction : null;
    const opened = openedFor === intent.id || dialed === "1";
    return (
      <Screen>
        <ScreenHeader title={m.minimal.confirmTitle} />
        <View style={{ alignItems: "center", gap: space[2], paddingTop: space[4] }}>
          <Payee name={intent.recipientName ?? fallbackName} detail={number} merchant={merchant} bill={bill} />
          <Text variant="hero" tabular adjustsFontSizeToFit numberOfLines={1}>{amountText(intent)}</Text>
          <Text variant="caption" color="textMuted">{stateLabel(intent.state, { verified: intent.verified, manuallyConfirmed: !intent.verified })}</Text>
          {photoShare ? (
            <Text variant="caption" color="textMuted" style={{ textAlign: "center" }}>
              {m.review.requestFrom(photoShare.requestedBy)}
            </Text>
          ) : null}
        </View>
        {meterNote ? <Text variant="label" color="attention" accessibilityRole="alert">{meterNote}</Text> : null}
        {contactNote ? <Text variant="label" color="attention" accessibilityRole="alert">{m.review.contactNotSaved(contactNote)}</Text> : null}
        {panel}
        {offerShare && ready ? <PhotoShareControl value={sharing} onChange={(on) => setShareFor(on ? intent.id : null)} disabled={busy} /> : null}
        {instruction === null ? (
          <EmptyState title={m.review.noRouteTitle} description={PAY_COPY.noRoute} />
        ) : !instruction.ok ? (
          <Text variant="label" color="attention" style={{ textAlign: "center" }}>{instruction.error}</Text>
        ) : (
          <View style={{ gap: space[2] }}>
            {dialed === "1" ? (
              <Text variant="bodyStrong" color="attention" accessibilityRole="alert" style={{ textAlign: "center" }}>
                {m.review.alreadyOpened}
              </Text>
            ) : null}
            <Text variant="caption" color="textMuted" tabular selectable style={{ textAlign: "center" }} accessibilityLabel={m.flow.codeToDialValue(instruction.display)}>{instruction.display}</Text>
            <Button label={opened ? m.review.refresh : m.review.openDialer} fullWidth loading={busy} disabled={!opened && busy} onPress={opened ? refresh : onDial} />
            <Button label={m.common.shareOrCopyCode} variant="ghost" size="sm" disabled={busy} onPress={onShare} />
            <Text variant="caption" color="textMuted" style={{ textAlign: "center" }}>{PAY_COPY.handoffNotice}</Text>
          </View>
        )}
        {note ? <Text variant="label" color="textSecondary" accessibilityLiveRegion="polite">{note}</Text> : null}
      </Screen>
    );
  }

  return (
    <Screen>
      <ScreenHeader title={PAY_COPY.reviewTitle} />
      {instruction?.ok ? <StepTrail current={1} /> : null}
      {summary}
      {meterNote ? <Text variant="label" color="attention" accessibilityRole="alert">{meterNote}</Text> : null}
      {contactNote ? <Text variant="label" color="attention" accessibilityRole="alert">{m.review.contactNotSaved(contactNote)}</Text> : null}
      {panel}
      {offerShare && instruction?.ok ? (
        <PhotoShareControl value={sharing} onChange={(on) => setShareFor(on ? intent.id : null)} disabled={busy} />
      ) : null}

      {instruction === null ? (
        <EmptyState title={m.review.noRouteTitle} description={PAY_COPY.noRoute} />
      ) : !instruction.ok ? (
        <Card style={{ gap: space[2] }}>
          <Text variant="bodyStrong">{m.review.cannotBuild}</Text>
          <Text variant="label" color="attention">
            {instruction.error}
          </Text>
        </Card>
      ) : (
        <View style={{ gap: space[3] }}>
          {dialed === "1" ? (
            <Text variant="bodyStrong" color="attention" accessibilityRole="alert" style={{ textAlign: "center" }}>
              {m.review.alreadyOpened}
            </Text>
          ) : null}
          {codeBox(instruction.display)}
          <Button label={m.review.openDialer} fullWidth loading={busy} disabled={openedFor === intent.id || dialed === "1"} onPress={onDial} />
          {openedFor === intent.id || dialed === "1" ? <Button label={m.review.refresh} variant="secondary" onPress={refresh} /> : null}
          <Button label={m.common.shareOrCopyCode} variant="secondary" fullWidth disabled={busy} onPress={onShare} />
          <SafetyNote>{PAY_COPY.handoffNotice}</SafetyNote>
        </View>
      )}

      {note ? (
        <Text variant="label" color="textSecondary" accessibilityLiveRegion="polite">
          {note}
        </Text>
      ) : null}
    </Screen>
  );
}
