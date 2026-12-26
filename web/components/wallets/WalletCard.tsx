import Link from "next/link";
import { WalletLogo } from "../brand/ProviderLogo";
import { Badge } from "../Badge";
import { InsightAmount } from "../insights/InsightAmount";
import { MakeDefaultButton } from "./MakeDefaultButton";
import { RecordBalanceForm } from "./RecordBalanceForm";
import { formatZonedDateTime } from "../../lib/format";
import { formatMoney, hasKnownScale } from "../../lib/insights/insights-facts";
import { isSupportedCurrency, minorUnitsPerMajor } from "../../lib/money";
import type { EnteredBalance, WalletRow } from "../../lib/wallets/wallets-data";
import {
  PROVIDER_LABEL,
  reasonText,
  STATUS_LABEL,
  STATUS_MEANING,
  STATUS_VARIANT,
  updateHint,
} from "../../lib/wallets/wallets-display";

// One wallet's balance and how far to trust it. Used by the Wallets list and
// by each wallet's own page.

const card = "rounded-card border border-border-subtle bg-surface p-4";
const link = "text-sm font-medium text-accent hover:underline";
const HISTORY_PER_WALLET = 3;

export function WalletCard({
  w,
  tz,
  entered,
  insightsEnabled,
  onOwnPage = false,
  recordOpen = false,
  checkCode,
}: {
  /** The published code that shows this wallet's balance; null when there is none. */
  checkCode: string | null;
  /** Open "I checked my balance" straight away (no balance yet, or arriving from Home's button). */
  recordOpen?: boolean;
  w: WalletRow;
  tz: string;
  entered: EnteredBalance[];
  insightsEnabled: boolean;
  /** On /wallets/[id] the name is already the page title, so it is not a link. */
  onOwnPage?: boolean;
}) {
  const b = w.balance;
  const headingId = `wallet-${w.id}`;
  return (
    <section aria-labelledby={headingId} className={`${card} flex flex-col gap-3`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-3">
          <WalletLogo provider={w.provider} name={w.name} size={44} />
          <div className="min-w-0">
          <h2 id={headingId} className="text-base font-semibold text-text-primary">
            {onOwnPage ? w.name : (
              <Link href={`/wallets/${w.id}`} className="underline-offset-4 hover:underline">
                {w.name}
              </Link>
            )}
          </h2>
          <p className="text-xs text-text-muted">
            {PROVIDER_LABEL[w.provider] ?? "Other"} · {w.currency}
            {w.isPrimary ? " · Default on Home" : ""}
          </p>
          </div>
        </div>
        <Badge variant={STATUS_VARIANT[b.status]}>{STATUS_LABEL[b.status]}</Badge>
      </div>

      <div>
        <p className="text-2xl font-semibold">
          {b.amountMinor === null
            ? <span className="text-text-muted">No balance yet</span>
            : (
              <InsightAmount
                kind="balance"
                text={formatMoney(b.amountMinor, w.currency)}
              />
            )}
        </p>
        <p className="mt-1 text-sm text-text-secondary">
          {STATUS_MEANING[b.status]}
        </p>
        <p className="mt-1 text-xs text-text-muted">
          {updateHint(b.basis, b.amountMinor !== null)}
        </p>
        {b.asOf && (
          <p className="mt-1 text-xs text-text-muted">
            {b.status === "estimated" ? "Starting from a balance " : ""}
            as of {formatZonedDateTime(b.asOf, tz)}
            {b.basis === "manual"
              ? " (entered by a member of this Space)"
              : " (from your provider’s message)"}
          </p>
        )}
        {b.reasons.length > 0 && (
          <ul className="mt-2 list-disc pl-5 text-xs text-text-muted">
            {b.reasons.map((r) => <li key={r}>{reasonText(r)}</li>)}
          </ul>
        )}
        {!hasKnownScale(w.currency) && b.amountMinor !== null && (
          <p className="mt-2 text-xs text-attention">
            OneLedger doesn’t yet know how {w.currency}{" "}
            amounts are divided, so this figure is shown as recorded.
          </p>
        )}
      </div>

      <RecordBalanceForm
        accountId={w.id}
        walletName={w.name}
        defaultOpen={recordOpen}
        checkCode={checkCode}
        currency={w.currency}
        wholeUnitsOnly={!isSupportedCurrency(w.currency) ||
          minorUnitsPerMajor(w.currency) === 1}
      />

      {entered.length > 0 && (
        <div>
          <h3 className="text-xs font-semibold text-text-secondary">
            Balances entered by hand
          </h3>
          <ul className="mt-1 flex flex-col gap-1 text-xs text-text-muted">
            {entered.slice(0, HISTORY_PER_WALLET).map((o) => (
              <li key={o.id}>
                <InsightAmount
                  kind="balance"
                  text={formatMoney(o.amountMinor, o.currency)}
                />{" "}
                on {formatZonedDateTime(o.asOf, tz)}
                {o.note ? ` — ${o.note}` : ""}
              </li>
            ))}
          </ul>
          {entered.length > HISTORY_PER_WALLET && (
            <p className="mt-1 text-xs text-text-muted">
              Showing the latest {HISTORY_PER_WALLET}. Earlier entries are kept.
            </p>
          )}
        </div>
      )}

      <div className="flex flex-wrap gap-4">
        {!onOwnPage && (
          <Link href={`/wallets/${w.id}`} className={link}>
            Open wallet<span className="sr-only">{" "}{w.name}</span>
          </Link>
        )}
        {!onOwnPage && (
          <Link
            href={`/transactions?wallet=${w.id}`}
            className={link}
          >
            Transactions<span className="sr-only">{" "}for {w.name}</span>
          </Link>
        )}
        {w.financialSourceId && insightsEnabled && (
          <Link
            href={`/insights?account=${w.financialSourceId}`}
            className={link}
          >
            Insights<span className="sr-only">{" "}for {w.name}</span>
          </Link>
        )}
        {!w.isPrimary && <MakeDefaultButton accountId={w.id} walletName={w.name} />}
        <Link href={`/settings/accounts/${w.id}`} className={link}>
          Wallet details<span className="sr-only">{" "}for {w.name}</span>
        </Link>
      </div>
    </section>
  );
}
