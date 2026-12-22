import { getAccounts, getCategorySuggestions } from "../../../lib/queries";
import { getCorrectionDraft } from "../../../lib/transaction-void";
import { PageHeader } from "../../../components/PageHeader";
import { ManualTransactionForm } from "../../../components/ManualTransactionForm";

export const dynamic = "force-dynamic";

export default async function NewTransactionPage({
  searchParams,
}: PageProps<"/transactions/new">) {
  const { wallet, from } = await searchParams;
  // "Add it again, corrected" from a voided entry.
  const fromId = typeof from === "string" && /^[0-9a-f-]{36}$/i.test(from) ? from : null;
  const [accounts, categorySuggestions, draft] = await Promise.all([
    getAccounts(),
    getCategorySuggestions(),
    fromId ? getCorrectionDraft(fromId) : null,
  ]);
  const activeAccounts = accounts.filter((a) => a.is_active);

  return (
    <div>
      <PageHeader title="Add transaction" subtitle="Manually record a transaction" />
      <ManualTransactionForm
        accounts={activeAccounts}
        defaultAccountId={activeAccounts.find((a) => a.id === (draft?.accountId ?? wallet))?.id}
        draft={draft ?? undefined}
        categorySuggestions={categorySuggestions}
      />
    </div>
  );
}
