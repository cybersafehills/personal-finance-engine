import { settlementBadge } from "../../../lib/transaction-status";
import { formatAmount } from "../../../shared/financial";
import { notFound } from "next/navigation";
import {
  getActiveWorkspaceId,
  getAuthUserId,
  getCategoryHistory,
  getCategorySuggestions,
  getSpaceMemberDirectory,
  getTransactionById,
  getTransactionDuplicateContext,
  getTransactionSpaceContext,
  getTransactionSplits,
} from "../../../lib/queries";
import { formatFullDateTime, formatRwf } from "../../../lib/format";
import { displayName } from "../../../lib/display-name";
import { isSupportedCurrency } from "../../../lib/money";
import { getPaymentLinkForTransaction } from "../../../lib/pay/intents";
import { isAssistedPayEnabled } from "../../../lib/pay/gate";
import { isRecurringPaymentsEnabled } from "../../../lib/recurring/gate";
import { messages } from "../../../lib/ussd/messages";
import Link from "next/link";
import { MoneyAmount } from "../../../components/MoneyAmount";
import { SenderAvatar, SenderFrom } from "../../../components/transfer-photos/SenderPhotos";
import { SenderPhotosScope } from "../../../components/transfer-photos/SenderPhotosScope";
import { Badge } from "../../../components/Badge";
import { CategoryCorrectionForm } from "../../../components/CategoryCorrectionForm";
import { TransactionSplitForm } from "../../../components/TransactionSplitForm";
import { TransactionAttributionPanel } from "../../../components/TransactionAttributionPanel";
import { TransactionTags } from "../../../components/TransactionTags";
import {
  getTransactionTags,
  getWorkspaceTags,
} from "../../../lib/transaction-tags";
import { TransactionDuplicateSection } from "../../../components/TransactionDuplicateSection";
import { TransactionVoidSection } from "../../../components/TransactionVoidSection";
import { getTransactionVoidState } from "../../../lib/transaction-void";
import { UtilityTokenReveal } from "../../../components/UtilityTokenReveal";
import { getUtilityTokenMeta, utilityTokenFeatureOn } from "../../../lib/sensitive/utility-token";

export const dynamic = "force-dynamic";

const SOURCE_PROVIDER_LABELS: Record<string, string> = {
  mtn_momo: "MTN MoMo",
  airtel_money: "Airtel Money",
  bank: "Bank",
  card: "Card",
  cash: "Cash",
  statement: "Imported statement",
  other: "Other",
};

function reasonToSentence(source: string | null): string {
  if (source === "manual") return "You corrected this category.";
  if (source === "rule") return "Matched an existing merchant rule.";
  if (source === "ai") return "Suggested automatically.";
  if (source === "system") return "Assigned by the system.";
  return "Not categorized yet.";
}

export default async function TransactionDetailPage({
  params,
}: PageProps<"/transactions/[id]">) {
  const { id } = await params;
  const transaction = await getTransactionById(id);

  if (!transaction) {
    notFound();
  }

  const canSplit = transaction.direction === "out" &&
    transaction.settlement_state === "settled" &&
    transaction.principal_effect_rwf !== null &&
    isSupportedCurrency(transaction.currency);
  const splits = canSplit ? await getTransactionSplits(id) : [];
  const paymentLink = await getPaymentLinkForTransaction(id);
  const categoryHistory = await getCategoryHistory(id);
  const latestDecision = categoryHistory[0] ?? null;
  const categorySuggestions = await getCategorySuggestions();

  const duplicateContext = await getTransactionDuplicateContext(id);
  const spaceContext = await getTransactionSpaceContext(id);

  const [transactionTags, activeWorkspaceId] = await Promise.all([
    getTransactionTags(id),
    getActiveWorkspaceId(),
  ]);
  const workspaceTagSuggestions = activeWorkspaceId
    ? await getWorkspaceTags(activeWorkspaceId)
    : [];
  // Prepaid-electricity token: only the existence and kWh are read here; the
  // token itself is fetched, decrypted and shown only on an explicit, audited
  // request (UtilityTokenReveal).
  const tokenMeta = await getUtilityTokenMeta(id);
  const isHousehold = spaceContext?.workspaceKind === "household";
  const [selfUserId, spaceMembers] = isHousehold
    ? await Promise.all([
        getAuthUserId(),
        getSpaceMemberDirectory(spaceContext!.workspaceId),
      ])
    : [null, []];
  const memberName = (userId: string | null): string => {
    if (!userId) return "Someone";
    const m = spaceMembers.find((x) => x.userId === userId);
    if (m?.displayName) return m.displayName;
    if (userId === selfUserId) return "You";
    return "A member";
  };
  const voidState = await getTransactionVoidState(id);
  const voided = voidState?.voided != null;
  const needsAttention =
    !voided && spaceContext != null && spaceContext.allocationStatus !== "allocated";
  const transactionEffectMinor = canSplit
    ? Math.abs(Number(transaction.principal_effect_rwf) + Number(transaction.fee_effect_rwf))
    : 0;

  const signedAmount =
    transaction.direction === "in"
      ? transaction.amount_rwf
      : transaction.direction === "out"
        ? -transaction.amount_rwf
        : 0;

  const settlement = voided
    ? { label: "Voided", variant: "neutral" as const }
    : settlementBadge(transaction);

  // "Pay <name> again" - only when assisted Pay is on for the active
  // workspace and the transaction carries a reusable send target
  // (a phone number or a merchant/bill reference). Prefills the Pay draft.
  const payAgainTarget: { type: string; param: string } | null = (() => {
    const ref = transaction.counterparty_reference?.trim();
    if (!ref) return null;
    switch (transaction.transaction_type) {
      case "send_money":
        return { type: "pay_person", param: `msisdn=${encodeURIComponent(ref)}` };
      case "airtime":
        return { type: "buy_airtime", param: `msisdn=${encodeURIComponent(ref)}` };
      case "merchant_payment":
        return { type: "pay_merchant", param: `merchant=${encodeURIComponent(ref)}` };
      case "bill_payment":
        return { type: "pay_bill", param: `ref=${encodeURIComponent(ref)}` };
      default:
        return null;
    }
  })();
  const payAgainHref =
    payAgainTarget && !voided && isAssistedPayEnabled(await getActiveWorkspaceId())
      ? `/pay/new/${payAgainTarget.type}?${payAgainTarget.param}${
          transaction.counterparty_name
            ? `&name=${encodeURIComponent(transaction.counterparty_name)}`
            : ""
        }`
      : null;

  // "Make this repeat": opens a recurring payment prefilled from this one
  // (RECURRING_PAYMENTS_ENABLED). The page re-reads the transaction within the
  // active Space; a failed or zero-amount one is not offered.
  const makeRepeatHref =
    !settlement && transaction.direction !== "neutral" && transaction.amount_rwf !== 0 &&
      isRecurringPaymentsEnabled(activeWorkspaceId)
      ? `/recurring?new=1&from=${encodeURIComponent(transaction.id)}`
      : null;

  return (
    <SenderPhotosScope transactions={[transaction]}>
    <div className="flex flex-col gap-4">
      <section className="rounded-card border border-border-subtle bg-surface px-6 py-7 text-center">
        <div className="mb-2 flex justify-center">
          <SenderAvatar
            transactionId={transaction.id}
            fallbackName={displayName(transaction)}
            size={56}
          />
        </div>
        <p className="text-sm font-medium text-text-muted">
          {displayName(transaction)}
        </p>
        <p className="text-xs text-text-muted empty:hidden">
          <SenderFrom transactionId={transaction.id} rowName={displayName(transaction)} />
        </p>
        <div className="mt-2">
          <MoneyAmount amountRwf={signedAmount} currency={transaction.currency} size="xl" unsigned={settlement !== null} />
        </div>
        <p className="mt-2 text-sm text-text-muted">
          {formatFullDateTime(transaction.occurred_at)}
        </p>
        {settlement && (
          <div className="mt-3">
            <Badge variant={settlement.variant}>{settlement.label}</Badge>
          </div>
        )}
      </section>

      {voided && voidState && (
        <TransactionVoidSection transactionId={transaction.id} state={voidState} />
      )}

      {payAgainHref && (
        <Link
          href={payAgainHref}
          className="flex min-h-11 items-center justify-center rounded-control bg-accent px-4 py-2.5 text-sm font-medium text-accent-foreground"
        >
          Pay {transaction.counterparty_name
            ? displayName(transaction)
            : "this recipient"}{" "}
          again
        </Link>
      )}

      {makeRepeatHref && (
        <Link
          href={makeRepeatHref}
          className="flex min-h-11 items-center justify-center rounded-control border border-border-subtle bg-surface px-4 py-2.5 text-sm font-medium text-text-primary hover:border-accent"
        >
          Make this repeat
        </Link>
      )}

      {paymentLink && (
        <section className="rounded-card border border-border-subtle bg-surface p-3 text-sm">
          <Link
            href={`/pay/${paymentLink.intentId}`}
            className="font-medium text-accent hover:underline"
          >
            {messages().pay.assisted.recon.preparedWithPay} →
          </Link>
        </section>
      )}

      {needsAttention && spaceContext && (
        <section
          role="status"
          className="rounded-card border border-attention-bg bg-attention-bg p-3 text-sm text-attention"
        >
          {spaceContext.allocationStatus === "needs_attribution"
            ? "This household transaction needs an attribution — say whose spending it was below."
            : "This transaction's Space couldn't be determined automatically."}
        </section>
      )}

      {duplicateContext && (
        <TransactionDuplicateSection context={duplicateContext} />
      )}

      {spaceContext && (
        <section
          aria-label="Where this came from"
          className="rounded-card border border-border-subtle bg-surface p-4"
        >
          <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">
            Where this came from
          </p>
          <dl className="mt-1.5 flex flex-col divide-y divide-border-subtle text-sm">
            {spaceContext.workspaceName && (
              <Row label="Space" value={spaceContext.workspaceName} />
            )}
            {spaceContext.sourceName && (
              <Row
                label="From"
                value={
                  (SOURCE_PROVIDER_LABELS[spaceContext.sourceProvider ?? ""] ??
                    spaceContext.sourceName) +
                  (spaceContext.sourceMaskedIdentifier
                    ? ` · ${spaceContext.sourceMaskedIdentifier}`
                    : "") +
                  (isHousehold &&
                  spaceContext.sourceOwnerUserId &&
                  spaceContext.sourceOwnerUserId !== selfUserId
                    ? ` · ${memberName(spaceContext.sourceOwnerUserId)}'s account`
                    : "")
                }
              />
            )}
            {isHousehold && spaceContext.performedByUserId && (
              <Row
                label="Paid by"
                value={memberName(spaceContext.performedByUserId)}
              />
            )}
            {isHousehold &&
              spaceContext.recordCreatedByUserId &&
              spaceContext.recordCreatedByUserId !==
                spaceContext.performedByUserId && (
                <Row
                  label="Added by"
                  value={memberName(spaceContext.recordCreatedByUserId)}
                />
              )}
            {spaceContext.ingestionConnectionLabel && (
              <Row
                label="Imported via"
                value={spaceContext.ingestionConnectionLabel}
              />
            )}
          </dl>
        </section>
      )}

      <section
        aria-label="Transaction details"
        className="rounded-card border border-border-subtle bg-surface p-4"
      >
        <dl className="flex flex-col divide-y divide-border-subtle text-sm">
          <Row label="Amount" value={(transaction.currency === "RWF" ? formatRwf(transaction.amount_rwf) : formatAmount(transaction.amount_rwf, transaction.currency, false))} />
          {transaction.fee_rwf > 0 && (
            <Row label="Fee" value={(transaction.currency === "RWF" ? formatRwf(transaction.fee_rwf) : formatAmount(transaction.fee_rwf, transaction.currency, false))} />
          )}
          <Row
            label="Direction"
            value={
              transaction.direction === "in"
                ? "Money in"
                : transaction.direction === "out"
                  ? "Money out"
                  : "Neutral"
            }
          />
          {transaction.balance_after_rwf !== null && (
            <Row
              label="Balance after"
              value={(transaction.currency === "RWF" ? formatRwf(transaction.balance_after_rwf) : formatAmount(transaction.balance_after_rwf, transaction.currency, false))}
            />
          )}
          <Row
            label="Type"
            value={transaction.transaction_type.replaceAll("_", " ")}
          />
          {transaction.counterparty_reference?.trim() && (
            <Row label="Reference" value={transaction.counterparty_reference.trim()} />
          )}
        </dl>
      </section>

      <section
        aria-label="Category"
        className="rounded-card border border-border-subtle bg-surface p-4"
      >
        <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">
          Category
        </p>
        <div className="mt-1.5 flex items-center gap-2">
          <p className="text-base font-medium text-text-primary">
            {transaction.category ?? "Uncategorized"}
            {transaction.subcategory ? ` · ${transaction.subcategory}` : ""}
          </p>
          {(!transaction.category ||
            ["provisional", "suggested", "conflict"].includes(transaction.category_decision_status)) && (
            <Badge variant="attention">Needs review</Badge>
          )}
        </div>
        {transaction.category_decision_status === "suggested" && transaction.suggested_category && (
          <p className="mt-1 text-sm text-text-secondary">
            Suggested category: {transaction.suggested_category}. Use the box below to accept it or pick another.
          </p>
        )}
        {transaction.category_decision_status === "conflict" && (
          <p className="mt-1 text-sm text-text-secondary">Your rules disagree about this one.</p>
        )}
        <p className="mt-1 text-sm text-text-muted">
          {latestDecision?.decision_reason ??
            reasonToSentence(transaction.category_source)}
        </p>
        {!voided && <CategoryCorrectionForm
          transactionId={transaction.id}
          currentCategory={transaction.category}
          currentSubcategory={transaction.subcategory}
          counterpartyName={transaction.counterparty_name}
          categorySuggestions={categorySuggestions}
        />}
        {categoryHistory.length > 1 && (
          <div className="mt-3 border-t border-border-subtle pt-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">
              Category history
            </p>
            <ul className="mt-1.5 flex flex-col gap-1.5">
              {categoryHistory.map((entry) => (
                <li key={entry.id} className="text-sm text-text-muted">
                  <span className="text-text-primary">
                    {entry.previous_category ?? "Uncategorized"} →{" "}
                    {entry.new_category ?? "Uncategorized"}
                  </span>
                  {" · "}
                  {entry.actor_type === "user" ? "you" : "system"}
                  {" · "}
                  {formatFullDateTime(entry.created_at)}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {(tokenMeta.present || tokenMeta.receipt) && (
        <UtilityTokenReveal
          transactionId={transaction.id}
          kwh={tokenMeta.kwh}
          canReveal={tokenMeta.present && utilityTokenFeatureOn()}
          meterLast4={tokenMeta.receipt?.meterLast4 ?? null}
          receiptId={tokenMeta.receipt?.status === "matched" ? tokenMeta.receipt.id : null}
        />
      )}

      <section
        aria-label="Tags"
        className="rounded-card border border-border-subtle bg-surface p-4"
      >
        <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">
          Tags
        </p>
        <p className="mt-1 text-sm text-text-muted">
          Free-form labels for your own filtering. Tagging a transaction
          never changes an already-generated statement.
        </p>
        <TransactionTags
          transactionId={transaction.id}
          tags={transactionTags}
          suggestions={workspaceTagSuggestions}
        />
      </section>

      {isHousehold && spaceContext && !voided && (
        <section
          aria-label="Attribution"
          className="rounded-card border border-border-subtle bg-surface p-4"
        >
          <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">
            Whose spending
          </p>
          <p className="mt-1 mb-2 text-sm text-text-muted">
            Household reports split spending by member. This doesn&apos;t
            move any money — it only changes how this expense is counted.
          </p>
          <TransactionAttributionPanel
            transactionId={transaction.id}
            members={spaceMembers}
            selfUserId={selfUserId}
            currentType={spaceContext.attributionType}
            currentAttributedUserId={spaceContext.attributedUserId}
            currentSplits={spaceContext.memberSplits}
          />
        </section>
      )}

      {canSplit && isSupportedCurrency(transaction.currency) && (
        <section
          aria-label="Budget split"
          className="rounded-card border border-border-subtle bg-surface p-4"
        >
          <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">
            Budget allocation
          </p>
          <p className="mt-1 text-sm text-text-muted">
            By default this transaction counts entirely toward its
            category&apos;s mapped allocation. Split it to divide the
            amount across multiple allocations instead.
          </p>
          <TransactionSplitForm
            transactionId={transaction.id}
            currency={transaction.currency}
            transactionEffectMinor={transactionEffectMinor}
            existingSplits={splits}
          />
        </section>
      )}

      {!voided && voidState && (
        <TransactionVoidSection transactionId={transaction.id} state={voidState} />
      )}
    </div>
    </SenderPhotosScope>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between py-2.5">
      <span className="text-text-muted">{label}</span>
      <span className="font-medium text-text-primary">{value}</span>
    </div>
  );
}
