import { useMessages } from "@/i18n/messages";
import { GuideAnchor } from "@/features/guides/GuideAnchor";
import * as Linking from "expo-linking";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useMemo } from "react";
import { View } from "react-native";

import {
  Badge,
  Button,
  Card,
  EmptyState,
  MoneyAmount,
  Screen,
  SkeletonBlock,
  Text,
} from "@/components/ds";
import {
  displayName,
  isBusinessPayment,
  isFailed,
  needsReview,
  formatRowAmount,
  settlementLabel,
  signedAmountRwf,
  transactionTypeLabel,
} from "@/features/transactions/display";
import { loadDetailExtras } from "@/features/transactions/detail";
import { ContactAvatar } from "@/features/profile/ContactAvatar";
import { SenderAvatar } from "@/features/transfer-photos/SenderAvatar";
import { candidateIds, useSenderSlots } from "@/features/transfer-photos/useSenderSlots";
import { AttributionPanel } from "@/features/transactions/AttributionPanel";
import { DuplicatesCard } from "@/features/transactions/DuplicatesCard";
import { VoidCard } from "@/features/transactions/VoidCard";
import { getVoidState } from "@/features/transactions/void";
import { useOffline } from "@/offline/offline-context";
import { MoveCard } from "@/features/transactions/MoveCard";
import { TransactionTags } from "@/features/transactions/TransactionTags";
import {
  attentionMessage,
  categoryReason,
  directionLabel,
  historyLine,
  whereFromRows,
} from "@/features/transactions/detailDisplay";
import { explainError } from "@/offline/status";
import { preparePayAgain, resolvePayAgainOffer } from "@/features/pay/context";
import { payAgainTarget } from "@/features/pay/target";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { useMoreFlags } from "@/features/more/flags-cache";
import { isInRequestedSpace, requestedWorkspaceId } from "@/features/spaces/spaces";
import { getTransactionById } from "@/features/transactions/queries";
import { ReceiptCard } from "@/features/receipts/ReceiptCard";
import { useQuery } from "@/hooks/useQuery";
import { config } from "@/lib/config";
import { formatFullDateTime } from "@/lib/kigali-time";
import { radii, space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";

export default function TransactionDetail() {
  const { colors } = useTheme();
  const recurringOn = useMoreFlags()?.recurring === true;
  const msg = useMessages();
  const t = msg.activity.detail;
  const { id } = useLocalSearchParams<{ id: string }>();
  const { active } = useActiveSpace();
  const load = useCallback(() => getTransactionById(id), [id]);
  const { data: transaction, loading, error, refresh } = useQuery(load, { cacheKey: `txn:${id}` });
  const senders = useSenderSlots([transaction], transaction);

  // "Pay X again": only when it can honestly work (see features/pay/context.ts).
  // Any doubt - config off, shared Space, odd reference - and the button is absent.
  // Whether it is *worth reserving* is known the moment the transaction is (the target
  // is pure), and everything slow is keyed by id alone, so it starts together with the
  // transaction instead of after it.
  const loadPrep = useCallback(() => preparePayAgain(id), [id]);
  const { data: payPrep, loading: payPrepLoading } = useQuery(loadPrep);
  const payTarget = useMemo(() => (transaction ? payAgainTarget(transaction) : null), [transaction]);
  const payOffer = useMemo(
    () => (transaction && payTarget ? resolvePayAgainOffer(transaction, payPrep) : null),
    [transaction, payTarget, payPrep],
  );
  const payDeciding = !!payTarget && payPrepLoading && !payPrep;

  // Where it came from, category history and tags. Each part may be missing on
  // its own; the screen shows whatever loaded.
  const loadExtras = useCallback(() => loadDetailExtras(id), [id]);
  const { data: extras, loading: extrasLoading, refresh: refreshExtras } = useQuery(loadExtras, { cacheKey: `txn-extras:${id}` });

  // Who may remove it, or that it was removed. Its own read: without it only the action is missing.
  const loadVoid = useCallback(() => getVoidState(id), [id]);
  const { data: voidState, refresh: refreshVoid } = useQuery(loadVoid, { cacheKey: `txn-void:${id}` });
  const { syncNow } = useOffline();

  if (!transaction) {
    return (
      <Screen>
        {loading ? (
          <Text variant="label" color="textMuted">
            {msg.common.loading}
          </Text>
        ) : (
          <EmptyState
            variant="setup"
            title={error ?? t.notAvailable}
            description={error ? undefined : t.removedOrMerged}
            action={
              error ? (
                <Button label={msg.common.tryAgain} variant="secondary" onPress={refresh} />
              ) : undefined
            }
          />
        )}
      </Screen>
    );
  }

  // A sender photo is only ever possible on a synced incoming row: reserve its avatar
  // (initials) straight away so the name never shifts when the photo request answers.
  const sender = senders.get(transaction.id);
  const senderPossible = candidateIds([transaction]).length > 0;
  const voided = !!voidState?.voided;
  const failed = isFailed(transaction);
  const unsettled = voided ? msg.activity.voiding.voided : settlementLabel(transaction);
  // 0 means there is no direction to show; the amount itself is never replaced by 0.
  const signed = signedAmountRwf(transaction);
  const money = (value: number) => formatRowAmount(value, transaction.currency);
  const context = extras?.context ?? null;
  const where = context ? whereFromRows(context, extras?.members ?? [], extras?.selfUserId ?? null) : [];
  const attention = attentionMessage(context?.allocationStatus);
  const latestReason = extras?.history[0]?.decision_reason ?? null;
  const history = extras?.history ?? [];

  // The Inbox covers the ACTIVE Space (the one the server is using), so a flagged
  // transaction anywhere else (or whose Space we couldn't read) is resolved in
  // the web's review queue instead.
  const duplicateReviewAction =
    context && isInRequestedSpace(context, requestedWorkspaceId(active))
      ? { label: t.reviewIt, onPress: () => router.push("/inbox") }
      : config.apiBaseUrl
        ? {
            label: t.reviewOnWeb,
            onPress: () => Linking.openURL(`${config.apiBaseUrl}/transactions/review`),
          }
        : null;

  const voidCard = (
    <VoidCard
      // A fresh confirm step per transaction, so a choice never carries across.
      key={`void:${transaction.id}`}
      transactionId={transaction.id}
      state={voidState}
      onChanged={() => {
        refresh();
        refreshVoid();
        void syncNow().catch(() => {});
      }}
      onCorrect={() => router.push({ pathname: "/add-transaction", params: { correct: transaction.id } })}
    />
  );

  return (
    <Screen>

      {/* Centred hero, like the web: who, how much, when. */}
      <Card style={{ gap: space[2], alignItems: "center" }}>
        <Text variant="caption" color="textMuted" style={{ textAlign: "center" }}>
          {transactionTypeLabel(transaction.transaction_type)}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space[2], maxWidth: "100%" }}>
          {sender || senderPossible ? <SenderAvatar slot={sender ?? { name: null, photoUri: null }} fallbackName={displayName(transaction)} size={44} /> : <ContactAvatar name={displayName(transaction)} kind={isBusinessPayment(transaction) ? "merchant" : "person"} size={44} />}
          <Text variant="heading" style={{ textAlign: "center", flexShrink: 1 }}>
            {displayName(transaction)}
          </Text>
        </View>
        {sender?.name ? (
          <Text variant="caption" color="textSecondary" style={{ textAlign: "center" }}>
            {t.sharedByPayer(sender.name)}
          </Text>
        ) : null}
        {/* The detail view is a deliberate destination: never masked. */}
        <MoneyAmount
          amountRwf={signed === 0 ? transaction.amount_rwf : signed}
          currency={transaction.currency.trim()}
          unsigned={signed === 0}
          size="xl"
          masked={false}
        />
        <Text variant="label" color="textMuted" style={{ textAlign: "center" }}>
          {formatFullDateTime(transaction.occurred_at)}
        </Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: space[2] }}>
          {unsettled ? <Badge variant={failed && !voided ? "attention" : "neutral"}>{unsettled}</Badge> : null}
          {needsReview(transaction) && !voided ? <Badge variant="attention">{t.needsReview}</Badge> : null}
        </View>
      </Card>

      {transaction.sync_state && transaction.sync_state !== "synced" ? (
        <Card style={{ gap: space[1] }} accessibilityRole="summary">
          <Text variant="bodyStrong">
            {transaction.sync_state === "failed" ? t.notSentTitle : t.savedOnPhone}
          </Text>
          <Text variant="label" color={transaction.sync_state === "failed" ? "attention" : "textSecondary"}>
            {transaction.sync_state === "failed"
              ? t.openSync(explainError(transaction.sync_error ?? null))
              : t.willSync}
          </Text>
        </Card>
      ) : null}

      {voided ? voidCard : null}

      {payTarget && !voided && (payDeciding || payOffer) ? (
        <View style={{ gap: space[1] }}>
          <Button
            label={t.payAgain(payTarget.name ?? t.thisRecipient)}
            fullWidth
            // Until the checks answer the button holds its place, not yet pressable.
            disabled={!payOffer}
            // Only the id travels: the form rebuilds the recipient from the
            // transaction itself, so a crafted deep link can't choose one.
            onPress={() =>
              router.push({ pathname: "/pay-again", params: { txn: transaction.id } })
            }
          />
          {/* The paying account, kept apart from the label (which names who is paid). */}
          <Text variant="caption" color="textMuted" style={{ textAlign: "center", minHeight: 18 }}>
            {payOffer?.account ? t.paidFrom(payOffer.account.name) : " "}
          </Text>
        </View>
      ) : null}

      {recurringOn && !failed && !voided && transaction.direction !== "neutral" && transaction.amount_rwf !== 0
        && (!transaction.sync_state || transaction.sync_state === "synced") ? (
        <Button
          label={transaction.direction === "in" ? t.comesInRegularly : t.makeRepeat}
          variant="secondary"
          fullWidth
          // Only the id travels; the form reads the transaction itself, in this Space.
          onPress={() => router.push({ pathname: "/recurring-edit", params: { txn: transaction.id } })}
        />
      ) : null}

      {attention && !voided ? (
        <Card style={{ backgroundColor: colors.attentionBg }}>
          <Text variant="label" color="attention" accessibilityRole="alert">
            {attention}
          </Text>
        </Card>
      ) : null}

      <DuplicatesCard
        context={extras?.duplicates ?? null}
        reviewAction={duplicateReviewAction}
        onOpen={(txnId) => router.push({ pathname: "/transaction/[id]", params: { id: txnId } })}
      />

      {voided ? null : <MoveCard key={`move:${transaction.id}`} transactionId={transaction.id} />}

      {extrasLoading && !extras ? <SkeletonBlock testID="detail-skeleton-where" height={104} radius={radii.card} /> : null}
      {where.length > 0 ? (
        <Card style={{ gap: space[3] }}>
          <Text variant="caption" color="textMuted" accessibilityRole="header">
            {t.whereFrom}
          </Text>
          {where.map((row) => (
            <Row key={row.label} label={row.label} value={row.value} />
          ))}
        </Card>
      ) : null}

      <Card style={{ gap: space[3] }}>
        <Row label={t.amount} value={money(transaction.amount_rwf)} />
        {transaction.fee_rwf > 0 ? <Row label={t.fee} value={money(transaction.fee_rwf)} /> : null}
        <Row label={t.direction} value={directionLabel(transaction.direction)} />
        {transaction.balance_after_rwf !== null ? (
          <Row label={t.balanceAfter} value={money(transaction.balance_after_rwf)} />
        ) : null}
        <Row label={t.type} value={t.rawType(transaction.transaction_type)} />
        {transaction.counterparty_reference ? (
          <Row label={t.reference} value={transaction.counterparty_reference} />
        ) : null}
      </Card>

      <ReceiptCard transactionId={transaction.id} />

      <GuideAnchor id="transaction-category"><Card style={{ gap: space[2] }}>
        <Text variant="caption" color="textMuted" accessibilityRole="header">
          {t.category}
        </Text>
        <Text variant="bodyStrong">
          {msg.activity.categoryName(transaction.category ?? "Uncategorized")}
          {transaction.subcategory ? ` · ${transaction.subcategory}` : ""}
        </Text>
        {needsReview(transaction) && transaction.suggested_category ? (
          <Row label={t.suggested} value={msg.activity.categoryName(transaction.suggested_category)} />
        ) : null}
        <Text variant="label" color="textMuted">
          {categoryReason(latestReason, context?.categorySource ?? null)}
        </Text>

        {failed || voided ? null : (
          <Button
            label={transaction.category ? t.changeCategory : t.chooseCategory}
            fullWidth
            onPress={() =>
              router.push({ pathname: "/category/[id]", params: { id: transaction.id } })
            }
          />
        )}

        {history.length > 1 ? (
          <View style={{ gap: space[2], marginTop: space[2] }}>
            <Text variant="caption" color="textMuted" accessibilityRole="header">
              {t.categoryHistory}
            </Text>
            {history.map((entry) => {
              const line = historyLine(entry);
              return (
                <Text key={entry.id} variant="label" color="textMuted">
                  <Text variant="label">{line.change}</Text>
                  {` · ${line.actor} · ${formatFullDateTime(entry.created_at)}`}
                </Text>
              );
            })}
          </View>
        ) : null}
      </Card>

      </GuideAnchor>
      {extrasLoading && !extras ? <SkeletonBlock testID="detail-skeleton-notes" height={120} radius={radii.card} /> : null}
      {context || (extras?.tags.length ?? 0) > 0 ? (
        <TransactionTags
          // A fresh editor per transaction (and per load), so edits never leak across.
          key={`${transaction.id}:${extras ? "loaded" : "pending"}`}
          transactionId={transaction.id}
          workspaceId={context?.workspaceId ?? null}
          initialTags={extras?.tags ?? []}
          suggestions={extras?.tagSuggestions ?? []}
        />
      ) : null}

      {extras?.attribution && !voided ? (
        <AttributionPanel
          // A fresh editor per transaction, so an earlier edit never leaks across.
          key={transaction.id}
          transactionId={transaction.id}
          current={extras.attribution}
          members={extras.members}
          selfUserId={extras.selfUserId}
          // The "needs attribution" banner above depends on it: reload once saved.
          onSaved={refreshExtras}
        />
      ) : null}

      {!voided && (!transaction.sync_state || transaction.sync_state === "synced") ? voidCard : null}

      {config.apiBaseUrl ? (
        <Button
          label={t.editOnWeb}
          variant="secondary"
          fullWidth
          onPress={() =>
            Linking.openURL(`${config.apiBaseUrl}/transactions/${transaction.id}`)
          }
        />
      ) : null}
    </Screen>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: space[3] }}>
      <Text variant="label" color="textMuted">
        {label}
      </Text>
      <Text variant="label" tabular style={{ flex: 1, textAlign: "right" }}>
        {value}
      </Text>
    </View>
  );
}
