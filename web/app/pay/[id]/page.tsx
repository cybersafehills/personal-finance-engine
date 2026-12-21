import { notFound } from "next/navigation";
import { PageHeader } from "../../../components/PageHeader";
import { EmptyState } from "../../../components/EmptyState";
import { ussdAmountMajor } from "../../../lib/pay/instruction";
import { PaymentResultStatus } from "../../../components/pay/PaymentResultStatus";
import { PaymentIntentPanel } from "../../../components/pay/PaymentIntentPanel";
import { PaymentSuccessSheet } from "../../../components/pay/PaymentSuccessSheet";
import { formatLocalMsisdn } from "../../../lib/pay/phone";
import { getAccounts, getActiveWorkspaceId, getBudgets } from "../../../lib/queries";
import { isPaymentIntentSurfaceEnabled } from "../../../lib/pay/gate";
import {
  getPaymentIntent,
  getTrustedRecipients,
  getUnlinkedRecentTransactions,
  isSessionFresh,
} from "../../../lib/pay/intents";
import { getServiceCodeById } from "../../../lib/ussd/queries";
import { getSplitPlan } from "../../../lib/pay/splits/plans";
import { buildPanelData } from "../../../lib/pay/splits/plan-state";
import { SplitPlanPanel } from "../../../components/pay/SplitPlanPanel";
import { messages } from "../../../lib/ussd/messages";

export const dynamic = "force-dynamic";

export default async function PaymentIntentPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ payee?: string; dialed?: string }>;
}) {
  const workspaceId = await getActiveWorkspaceId();
  if (!isPaymentIntentSurfaceEnabled(workspaceId)) {
    return (
      <div>
        <PageHeader title="Pay" backHref="/pay/activity" backLabel="Payment activity" />
        <EmptyState
          title={messages().pay.disabledTitle}
          description={messages().pay.disabledBody}
        />
      </div>
    );
  }

  const { id } = await params;
  const query = await searchParams;
  const payeeNotSaved = query.payee === "failed";
  const dialedUnrecorded = query.dialed === "1";
  const result = await getPaymentIntent(id);
  if (!result) notFound();
  const { intent, events, reconciliations, linkedTransaction } = result;

  const needsLinkPicker =
    !intent.linked_transaction_id &&
    ["initiated", "awaiting_verification", "requires_reconciliation"].includes(intent.state);

  // Secondary lookups only decorate the page. A failure in any of them must
  // not take down the whole screen right after a payment succeeded.
  const soft = <T,>(p: Promise<T>, fallback: T): Promise<T> =>
    p.catch((err) => {
      console.error("pay/[id] secondary fetch failed:", err);
      return fallback;
    });
  const [accounts, budgets, recipients, serviceCode, sessionFresh, unlinkedTransactions] =
    await Promise.all([
      soft(getAccounts(), []),
      soft(getBudgets(), []),
      soft(getTrustedRecipients(), []),
      intent.service_code_id
        ? soft(getServiceCodeById(intent.service_code_id), null)
        : Promise.resolve(null),
      soft(isSessionFresh(), false),
      needsLinkPicker ? soft(getUnlinkedRecentTransactions(id), []) : Promise.resolve([]),
    ]);

  // A payment that is one part of a split also shows the whole plan.
  const split = intent.split_plan_id
    ? await soft(getSplitPlan(intent.split_plan_id), null)
    : null;

  const sourceAccountName =
    accounts.find((a) => a.id === intent.source_account_id)?.name ?? null;
  const budgetName = budgets.find((b) => b.id === intent.budget_id)?.name ?? null;
  const trust = recipients.find((r) => r.id === intent.trusted_recipient_id);

  return (
    <div>
      <PageHeader
        title={messages().pay.assisted.reviewTitle}
        backHref="/pay/activity"
        backLabel={messages().pay.assisted.activityTitle}
      />

      {payeeNotSaved && (
        <p className="mb-4 text-sm text-attention" role="status">
          The payee couldn&apos;t be saved. This payment is prepared as usual.
        </p>
      )}

      <div className="mb-5">
        <PaymentResultStatus
          intentId={intent.id}
          since={intent.updated_at}
          state={intent.state}
          verified={!!intent.verified_at}
          amountLabel={`${ussdAmountMajor(intent).toLocaleString()} ${intent.currency}`}
          recipient={intent.recipient_name}
        />
      </div>

      {intent.state === "successful" && (
        <PaymentSuccessSheet
          intentId={intent.id}
          verified={!!intent.verified_at}
          updatedAt={intent.updated_at}
          amountLabel={`${ussdAmountMajor(intent).toLocaleString()} ${intent.currency}`}
          recipient={intent.recipient_name ?? (intent.merchant_code ? `merchant ${intent.merchant_code}` : null)}
          number={intent.recipient_msisdn_normalized
            ? formatLocalMsisdn(intent.recipient_msisdn_normalized)
            : intent.recipient_msisdn_masked}
          transactionId={intent.linked_transaction_id}
        />
      )}

      {split && (
        <div className="mb-5">
          <SplitPlanPanel
            planId={split.plan.id}
            kind={split.plan.kind}
            totalParts={split.plan.planned_parts.length}
            currentIntentId={intent.id}
            parts={split.parts.map((p) => ({
              id: p.id,
              index: p.split_index,
              amountMinor: String(p.amount_minor),
              state: p.state,
              verifiedAt: p.verified_at,
              manuallyConfirmedAt: p.manually_confirmed_at,
            }))}
            {...(({ next, remainingMinor, canSendRemaining }) => ({
              next:
                next.status === "ready" || next.status === "waiting" || next.status === "blocked"
                  ? { status: next.status, index: next.index }
                  : { status: next.status },
              remainingMinor,
              canSendRemaining,
            }))(buildPanelData(split.plan, split.parts))}
          />
        </div>
      )}

      <PaymentIntentPanel
        dialedUnrecorded={dialedUnrecorded}
        intent={intent}
        serviceCode={
          serviceCode
            ? {
                state: serviceCode.state,
                ussd_template: serviceCode.ussd_template,
                accepts_parameters: serviceCode.accepts_parameters,
                slug: serviceCode.slug,
                parameters: serviceCode.parameters.map((p) => ({
                  key: p.key,
                  kind: p.kind,
                  required: p.required,
                  format_regex: p.format_regex,
                  min_length: p.min_length,
                  max_length: p.max_length,
                })),
              }
            : null
        }
        sessionFresh={sessionFresh}
        sourceAccountName={sourceAccountName}
        budgetName={budgetName}
        trustStatus={trust?.trust_status ?? null}
        reconciliations={reconciliations.map((r) => ({
          id: r.id,
          transaction_id: r.transaction_id,
          match_method: r.match_method,
          status: r.status,
          applied_at: r.applied_at,
          matched_on: r.matched_on,
        }))}
        linkedTransaction={
          linkedTransaction
            ? {
                id: linkedTransaction.id,
                occurred_at: linkedTransaction.occurred_at,
                amount_rwf: linkedTransaction.amount_rwf,
                fee_rwf: linkedTransaction.fee_rwf,
                counterparty_name: linkedTransaction.counterparty_name,
              }
            : null
        }
        unlinkedTransactions={unlinkedTransactions.map((tx) => ({
          id: tx.id,
          occurred_at: tx.occurred_at,
          amount_rwf: tx.amount_rwf,
          counterparty_name: tx.counterparty_name,
        }))}
      />

      <section className="mt-8">
        <h2 className="mb-2 text-sm font-semibold text-text-secondary">
          {messages().pay.assisted.timeline}
        </h2>
        <ol className="flex flex-col gap-2 text-sm">
          {events.map((e) => (
            <li key={e.id} className="flex items-baseline justify-between gap-3">
              <span className="text-text-primary">
                {e.event_type.replace(/_/g, " ")}
                {e.from_state && e.to_state ? ` (${e.from_state} → ${e.to_state})` : ""}
              </span>
              <span className="shrink-0 text-xs text-text-muted">
                {new Date(e.created_at).toLocaleString()}
              </span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
