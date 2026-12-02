import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "../../../../components/PageHeader";
import { EmptyState } from "../../../../components/EmptyState";
import { PaymentDraftForm } from "../../../../components/pay/PaymentDraftForm";
import { getAccounts, getActiveWorkspaceId, getBudgets, getTransactionById } from "../../../../lib/queries";
import { payAgainTarget } from "../../../../lib/home/quick-contacts";
import { formatLocalMsisdn } from "../../../../lib/pay/phone";
import { isAssistedPayEnabled, isPaySplitsEnabled } from "../../../../lib/pay/gate";
import { getRecentRecipients, getTrustedRecipients } from "../../../../lib/pay/intents";
import { messages } from "../../../../lib/ussd/messages";

export const dynamic = "force-dynamic";

const PAYMENT_TYPES = [
  "pay_person",
  "pay_merchant",
  "pay_bill",
  "buy_electricity",
  "buy_airtime",
  "government",
] as const;
type PaymentType = (typeof PAYMENT_TYPES)[number];

// Person and merchant payments are easy to start on the wrong one - this
// lets someone flip to the other form without walking back through Pay.
const SWITCH_TYPE: Partial<Record<PaymentType, PaymentType>> = {
  pay_person: "pay_merchant",
  pay_merchant: "pay_person",
};

export default async function NewPaymentPage({
  params,
  searchParams,
}: {
  params: Promise<{ type: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { type } = await params;
  if (!(PAYMENT_TYPES as readonly string[]).includes(type)) notFound();
  const paymentType = type as PaymentType;

  const workspaceId = await getActiveWorkspaceId();
  if (!isAssistedPayEnabled(workspaceId)) {
    return (
      <div>
        <PageHeader title="Pay" backHref="/" backLabel="Home" />
        <EmptyState
          title={messages().pay.disabledTitle}
          description={messages().pay.disabledBody}
        />
      </div>
    );
  }

  const sp = await searchParams;
  const [accounts, budgets, trustedRecipients, recentRecipients] = await Promise.all([
    getAccounts(),
    getBudgets(),
    getTrustedRecipients(),
    getRecentRecipients(6),
  ]);

  // Opened from Home's Quick transfer: `from` names one of the user's own past
  // payments (read under RLS), so the number never travels in the link.
  const past = typeof sp.from === "string" ? await getTransactionById(sp.from) : null;
  const target = past ? payAgainTarget(past) : null;
  const again = target?.type === paymentType ? target : null;

  const t = messages().pay.assisted;
  const switchTarget = SWITCH_TYPE[paymentType];

  return (
    <div>
      <PageHeader
        title={t.newTitle[paymentType]}
        subtitle={t.feeNotice}
        backHref="/"
        backLabel="Home"
        action={switchTarget && (
          <Link
            href={`/pay/new/${switchTarget}`}
            className="inline-flex w-fit shrink-0 items-center gap-1 rounded-control border border-border-subtle px-3 py-2 text-sm font-medium text-accent hover:bg-background"
          >
            {t.switchType[paymentType as keyof typeof t.switchType]}
          </Link>
        )}
      />
      <PaymentDraftForm
        type={paymentType}
        accounts={accounts
          .filter((a) => a.is_active)
          .map((a) => ({ id: a.id, name: a.name, provider: a.provider, currency: a.currency }))}
        budgets={budgets
          .filter((b) => b.status === "active")
          .map((b) => ({ id: b.id, name: b.name, status: b.status }))}
        trustedRecipients={trustedRecipients.map((r) => ({
          id: r.id,
          display_name: r.display_name,
          kind: r.kind,
          normalized_msisdn: r.normalized_msisdn,
          merchant_code: r.merchant_code,
          trust_status: r.trust_status,
        }))}
        recentRecipients={recentRecipients}
        splitsEnabled={isPaySplitsEnabled(workspaceId)}
        defaults={{
          accountId: typeof sp.account === "string" ? sp.account : undefined,
          budgetId: typeof sp.budget === "string" ? sp.budget : undefined,
          recipientId: typeof sp.recipient === "string" ? sp.recipient : undefined,
          // "Pay again" deep link from a transaction's detail page.
          recipientName: typeof sp.name === "string" ? sp.name : again?.name ?? undefined,
          msisdn: typeof sp.msisdn === "string"
            ? sp.msisdn
            : again?.type === "pay_person" ? formatLocalMsisdn(again.msisdn) : undefined,
          merchantCode: typeof sp.merchant === "string"
            ? sp.merchant
            : again?.type === "pay_merchant" ? again.merchantCode : undefined,
          billingReference: typeof sp.ref === "string" ? sp.ref : undefined,
        }}
      />
    </div>
  );
}
