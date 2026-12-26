import { notFound } from "next/navigation";
import { PageHeader } from "../../../../components/PageHeader";
import { EmptyState } from "../../../../components/EmptyState";
import { PaymentDraftForm } from "../../../../components/pay/PaymentDraftForm";
import { ReceiverPaymentForm } from "../../../../components/pay/ReceiverPaymentForm";
import {
  getAccounts,
  getActiveWorkspaceId,
  getBudgets,
  getTransactionById,
  getTransactions,
} from "../../../../lib/queries";
import { payAgainTarget } from "../../../../lib/home/quick-contacts";
import { formatLocalMsisdn, providerNetworkForAccount } from "../../../../lib/pay/phone";
import { recentPayees, savedPayee, templatePrefill, type Payee } from "../../../../lib/pay/payees";
import { EKASH_CODE_SLUG } from "../../../../lib/pay/ekash";
import { loadAppSettings } from "../../../../lib/app-content";
import { supabaseSession } from "../../../../lib/supabase-session-server";
import { getServiceCodeBySlug } from "../../../../lib/ussd/queries";
import {
  isAssistedPayEnabled,
  isPaySplitsEnabled,
  isTrustedRecipientsEnabled,
} from "../../../../lib/pay/gate";
import { getMeters, getPaymentTemplates, getRecentRecipients, getTrustedRecipients } from "../../../../lib/pay/intents";
import { phoneVerificationForSession } from "../../../../lib/phone-numbers/gate";
import { listPhoneNumbers } from "../../../../lib/phone-numbers/service";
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

/**
 * eKash's entry in the USSD directory, or null if it isn't current. Pausing it there
 * turns eKash off here; the code itself comes from App content, as on the phone.
 */
async function currentEkashEntry(): Promise<{ caution: string | null } | null> {
  const code = await getServiceCodeBySlug(EKASH_CODE_SLUG);
  if (!code || code.state !== "published") return null;
  if (code.effective_to && Date.parse(code.effective_to) <= Date.now()) return null;
  return { caution: code.caution_text };
}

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
  const param = (key: string) => (typeof sp[key] === "string" ? (sp[key] as string) : undefined);
  const activeBudgets = budgets
    .filter((b) => b.status === "active")
    .map((b) => ({ id: b.id, name: b.name, status: b.status }));

  // People, banks and merchants share one receiver box.
  if (paymentType === "pay_person" || paymentType === "pay_merchant") {
    const [past, entry, content] = await Promise.all([
      getTransactions({ limit: 60, direction: "out" }),
      currentEkashEntry(),
      loadAppSettings(await supabaseSession()),
    ]);
    const ekash = entry && content.ekashCode
      ? { template: content.ekashCode, caution: entry.caution }
      : null;
    const saved = trustedRecipients
      .map(savedPayee)
      .filter((p): p is Payee => p !== null);
    const picked = saved.find((p) => p.savedId === param("recipient"));
    const msisdn = param("msisdn");
    const merchant = param("merchant");
    // A saved template, read under RLS. It keeps only a masked phone number, so a
    // person's full number comes from the saved payee it was linked to.
    const templateId = param("template");
    const template = templateId
      ? (await getPaymentTemplates()).find((x) => x.id === templateId && x.payment_type === paymentType)
      : undefined;
    const fromTemplate = template ? templatePrefill(template, saved) : null;
    // The address only says what to start with; the box can be changed.
    const prefill = picked
      ? { text: picked.text, choice: picked.choice, name: picked.name }
      : fromTemplate
      ? fromTemplate
      : merchant
      ? { text: merchant, choice: "merchant" as const }
      : msisdn
      ? { text: msisdn, choice: "phone" as const }
      : again
      ? {
        text: again.type === "pay_person" ? formatLocalMsisdn(again.msisdn) : again.merchantCode,
        choice: again.type === "pay_person" ? "phone" as const : "merchant" as const,
        name: again.name ?? undefined,
      }
      : {};

    return (
      <ReceiverPaymentForm
        startAs={paymentType}
        accounts={accounts
          .filter((a) => a.is_active && a.currency === "RWF" && providerNetworkForAccount(a.provider))
          .map((a) => ({ id: a.id, name: a.name, provider: a.provider, currency: a.currency }))}
        budgets={activeBudgets}
        savedPayees={saved}
        recentPayees={recentPayees(past, saved)}
        defaults={{
          accountId: param("account"),
          budgetId: param("budget"),
          ...prefill,
          name: param("name") ?? prefill.name,
          amount: param("amount") ?? fromTemplate?.amount,
        }}
        fromLink={!!(msisdn || merchant || templateId || param("name"))}
        canSavePayee={isTrustedRecipientsEnabled(workspaceId)}
        splitsEnabled={isPaySplitsEnabled(workspaceId)}
        ekash={ekash}
        ekashLimit={content.ekashLimit}
        airtelMenu={content.airtelMenu}
        quickAmounts={content.amounts}
      />
    );
  }

  // Airtime and electricity have an MTN code only, dialled on the paying SIM.
  const utility = paymentType === "buy_airtime" || paymentType === "buy_electricity";
  const [meters, phones] = await Promise.all([
    paymentType === "buy_electricity" ? getMeters(workspaceId) : Promise.resolve([]),
    paymentType === "buy_airtime" ? listPhoneNumbers().catch(() => []) : Promise.resolve([]),
  ]);

  return (
    <div>
      <PageHeader
        title={t.newTitle[paymentType]}
        subtitle={t.feeNotice}
        backHref="/"
        backLabel="Home"
      />
      <PaymentDraftForm
        type={paymentType}
        accounts={accounts
          .filter((a) => a.is_active && (!utility || (a.currency === "RWF" && providerNetworkForAccount(a.provider) === "mtn")))
          .map((a) => ({ id: a.id, name: a.name, provider: a.provider, currency: a.currency }))}
        budgets={activeBudgets}
        trustedRecipients={trustedRecipients.map((r) => ({
          id: r.id,
          display_name: r.display_name,
          kind: r.kind,
          normalized_msisdn: r.normalized_msisdn,
          merchant_code: r.merchant_code,
          trust_status: r.trust_status,
        }))}
        recentRecipients={recentRecipients}
        meters={meters}
        phones={phones}
        canVerifyPhone={await phoneVerificationForSession().catch(() => false)}
        defaults={{
          accountId: param("account"),
          budgetId: param("budget"),
          recipientId: param("recipient"),
          // "Pay again" deep link from a transaction's detail page.
          recipientName: param("name"),
          msisdn: param("msisdn"),
          billingReference: param("ref"),
        }}
      />
    </div>
  );
}
