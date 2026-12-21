"use client";

import Link from "next/link";
import { formatRwf, dateGroupLabel, formatTime } from "../lib/format";
import { EyeIcon, EyeOffIcon } from "./icons";
import { usePrivacy } from "./PrivacyProvider";

export function BalanceCard({
  balanceRwf,
  asOfIso,
  label = "MTN Mobile Money",
  walletCount = 1,
  excludedCount = 0,
  corner,
  addBalanceHref,
}: {
  /** Set when there is no balance yet: the card offers to add one instead of a bare "—". */
  addBalanceHref?: string;
  /** The budget ring, at the foot of the card. */
  corner?: React.ReactNode;
  balanceRwf: number | null;
  /** Under the amount: the wallet's name, or "All N wallets". */
  label?: string;
  /** More than 1 = a total across wallets: the date is the OLDEST figure and a link to Wallets shows. */
  walletCount?: number;
  /** Wallets left out of the total (no balance, or one you typed in). */
  excludedCount?: number;
  /** occurred_at of the transaction this balance is derived from - null
   *  when there's no transaction history yet (a legitimate empty state,
   *  not unavailable data - see lib/queries.ts's getCurrentBalance). */
  asOfIso: string | null;
}) {
  const {
    isBalanceMasked,
    balanceHiddenByPrivacyMode,
    toggleBalanceVisible,
    isSavingBalanceVisibility,
  } = usePrivacy();

  return (
    <section className="rounded-card bg-accent px-6 py-7 text-accent-foreground shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-accent-foreground/80">
          Current balance
        </p>
        <button
          type="button"
          onClick={toggleBalanceVisible}
          disabled={balanceHiddenByPrivacyMode || isSavingBalanceVisibility}
          aria-label={
            balanceHiddenByPrivacyMode
              ? "Balance hidden by full privacy mode"
              : isBalanceMasked
                ? "Show current balance"
                : "Hide current balance"
          }
          title={
            balanceHiddenByPrivacyMode
              ? "Balance is hidden by full privacy mode (Settings → Privacy and security)"
              : isBalanceMasked
                ? "Show current balance"
                : "Hide current balance"
          }
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-accent-foreground/80 transition-colors hover:bg-accent-foreground/10 hover:text-accent-foreground focus-visible:bg-accent-foreground/10 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isBalanceMasked ? (
            <EyeOffIcon className="h-5 w-5" />
          ) : (
            <EyeIcon className="h-5 w-5" />
          )}
        </button>
      </div>

      <p className="mt-2 text-4xl font-semibold tabular-nums sm:text-5xl">
        {isBalanceMasked
          ? "••••••"
          : balanceRwf !== null
            ? formatRwf(balanceRwf)
            : "—"}
      </p>
      <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <p className="text-sm text-accent-foreground/70">
          {label}
          {excludedCount > 0 && ` · ${excludedCount} not included`}
          {(walletCount > 1 || excludedCount > 0) && (
            <>
              {" · "}
              <Link href="/wallets" className="underline underline-offset-2">
                See each wallet
              </Link>
            </>
          )}
        </p>
        {/* Freshness, not an amount - never masked, and never implied to
            be "live": this balance is only ever as current as the most
            recent transaction MoMo has reported (master prompt §7/§11.4). */}
        {asOfIso && (
          <p className="text-xs text-accent-foreground/60">
            {walletCount > 1 ? "Oldest figure" : "Updated"} {dateGroupLabel(asOfIso)}, {formatTime(asOfIso)}
          </p>
        )}
      </div>
      {addBalanceHref && balanceRwf === null && (
        <Link
          href={addBalanceHref}
          className="mt-3 inline-flex min-h-11 items-center rounded-full bg-accent-foreground px-4 text-sm font-semibold text-accent hover:opacity-90"
        >
          Add your balance
        </Link>
      )}
      {corner && <div className="mt-3 flex justify-end">{corner}</div>}
    </section>
  );
}
