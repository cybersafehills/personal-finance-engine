import Link from "next/link";
import { readTypedAmount } from "../../lib/typed-amount";
import {
  getAccounts,
  getLifetimeFlowTotals,
  getReviewQueueCount,
  getTransactions,
} from "../../lib/queries";
import { TransactionList } from "../../components/TransactionList";
import { SenderPhotosScope } from "../../components/transfer-photos/SenderPhotosScope";
import { TransactionSearchBar } from "../../components/TransactionSearchBar";
import { LifetimeFlowBadge } from "../../components/LifetimeFlowBadge";
import { PageHeader } from "../../components/PageHeader";
import { countOpenReceipts } from "../../lib/utility-receipts";
import { parseTransactionPeriod, periodStartIso } from "../../lib/transaction-period";

const PAGE_SIZE = 100;
const MAX_ROWS = 1000;

export const dynamic = "force-dynamic";

function parseAmount(value: string | string[] | undefined): number | undefined {
  if (typeof value !== "string" || !value.trim()) return undefined;
  // Read like every other typed amount: "5.000" and "5,000" both filter at 5,000.
  const read = readTypedAmount(value, "RWF");
  return read.ok && read.minor <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(read.minor) : undefined;
}

export default async function TransactionsPage({
  searchParams,
}: PageProps<"/transactions">) {
  const sp = await searchParams;
  const str = (v: string | string[] | undefined) =>
    typeof v === "string" && v.trim() ? v.trim() : undefined;

  const categoryFilter = str(sp.category);
  const q = str(sp.q);
  const direction = ((): "in" | "out" | "neutral" | undefined => {
    const d = str(sp.direction);
    return d === "in" || d === "out" || d === "neutral" ? d : undefined;
  })();
  const currency = str(sp.currency);
  const sourceId = str(sp.account);
  // The Account filter: one wallet, so manual entries (which carry no financial
  // source) are included. `?account=<source>` is still honoured for old links.
  const wallet = str(sp.wallet);
  const walletId = wallet && /^[0-9a-f-]{36}$/i.test(wallet) ? wallet : undefined;
  const period = parseTransactionPeriod(str(sp.period));
  const needsReview = str(sp.review) === "1";
  // "Show more" asks for another page; one extra row tells us whether there is one.
  const requested = Math.floor(Number(str(sp.limit)));
  const limit = Number.isFinite(requested)
    ? Math.min(MAX_ROWS, Math.max(PAGE_SIZE, requested))
    : PAGE_SIZE;
  const amountMin = parseAmount(sp.min);
  const amountMax = parseAmount(sp.max);

  const accounts = await getAccounts();
  const walletSourceId = accounts.find((a) => a.id === walletId)?.financial_source_id ?? undefined;

  const [fetched, reviewQueueCount, lifetimeFlow, openReceiptCount] = await Promise
    .all([
      getTransactions({
        limit: limit + 1,
        since: period ? periodStartIso(period, new Date()) : undefined,
        needsReview,
        category: categoryFilter,
        q,
        direction,
        currency,
        sourceId,
        accountId: walletId,
        accountSourceId: walletSourceId,
        amountMin,
        amountMax,
      }),
      getReviewQueueCount(),
      getLifetimeFlowTotals(),
      countOpenReceipts(),
    ]);

  const hasMore = fetched.length > limit;
  const transactions = hasMore ? fetched.slice(0, limit) : fetched;
  const moreParams = new URLSearchParams(
    Object.entries(sp).flatMap(([k, v]) => typeof v === "string" && k !== "limit" ? [[k, v]] : []),
  );
  moreParams.set("limit", String(limit + PAGE_SIZE));

  const accountOptions = accounts.map((a) => ({
    id: a.id,
    sourceId: a.financial_source_id,
    label: a.name,
  }));
  const walletName = accounts.find((a) => a.id === walletId)?.name;
  const currencies = Array.from(new Set(accounts.map((a) => a.currency))).sort();

  const hasSearch = Boolean(
    q || direction || currency || sourceId || walletId || period || needsReview ||
      amountMin !== undefined || amountMax !== undefined,
  );

  return (
    <div>
      <PageHeader
        title={categoryFilter ?? walletName ?? "Transactions"}
        action={
          <div className="flex items-center gap-3">
            {(categoryFilter || walletId) && (
              <Link
                href="/transactions"
                className="rounded px-2 py-1 text-sm font-medium text-text-secondary hover:text-text-primary"
              >
                Clear filter
              </Link>
            )}
            <Link
              href="/transactions/review"
              className="text-sm font-medium text-accent hover:underline"
            >
              Review queue{reviewQueueCount > 0 ? ` (${reviewQueueCount})` : ""}
            </Link>
            {openReceiptCount > 0 && (
              <Link
                href="/transactions/receipts"
                className="text-sm font-medium text-accent hover:underline"
              >
                Electricity receipts ({openReceiptCount})
              </Link>
            )}
            <Link
              href="/transactions/transfers"
              className="text-sm font-medium text-accent hover:underline"
            >
              Transfers
            </Link>
            <Link
              href="/transactions/new"
              className="min-h-11 rounded-control bg-accent px-4 py-2.5 text-sm font-medium text-accent-foreground"
            >
              Add transaction
            </Link>
          </div>
        }
      />

      <LifetimeFlowBadge totals={lifetimeFlow} />

      <TransactionSearchBar accounts={accountOptions} currencies={currencies} />

      {hasSearch && (
        <p className="mb-3 text-sm text-text-muted">
          {hasMore
            ? `Showing the latest ${transactions.length} matches`
            : `${transactions.length} match${transactions.length === 1 ? "" : "es"}`}
        </p>
      )}

      <SenderPhotosScope transactions={transactions}>
        <TransactionList
          transactions={transactions}
          emptyTitle={
            hasSearch
              ? "No transactions match your search"
              : categoryFilter
                ? `No transactions in ${categoryFilter}`
                : "No transactions yet"
          }
        />
      </SenderPhotosScope>

      <p className="mt-4 text-center text-sm">
        <Link href="/transactions/voided" className="font-medium text-accent hover:underline">
          Voided entries
        </Link>
      </p>

      {hasMore && limit < MAX_ROWS && (
        <div className="mt-4 flex justify-center">
          <Link
            href={`/transactions?${moreParams}`}
            scroll={false}
            className="flex min-h-11 items-center rounded-control border border-border-strong px-4 text-sm font-medium text-text-primary hover:bg-surface"
          >
            Show more
          </Link>
        </div>
      )}
      {hasMore && limit >= MAX_ROWS && (
        <p className="mt-4 text-center text-xs text-text-muted">
          Showing the latest {MAX_ROWS}. Narrow it with a search, period or account to see the rest.
        </p>
      )}
    </div>
  );
}
