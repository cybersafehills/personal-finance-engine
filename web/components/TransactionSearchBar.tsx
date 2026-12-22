"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { TRANSACTION_PERIODS } from "../lib/transaction-period";

type AccountOption = { id: string; sourceId: string | null; label: string };

const DIRECTIONS = [
  { value: "", label: "Any" },
  { value: "out", label: "Money out" },
  { value: "in", label: "Money in" },
  { value: "neutral", label: "Neutral" },
] as const;

/**
 * Search + filter row for the transactions ledger. Every control is
 * URL-driven (?q, ?direction, ?currency, ?wallet, ?min, ?max) so the
 * server component re-queries and deep links stay shareable. The `?category`
 * param set elsewhere is preserved.
 */
export function TransactionSearchBar({
  accounts,
  currencies,
}: {
  accounts: AccountOption[];
  currencies: string[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const [text, setText] = useState(params.get("q") ?? "");
  const [open, setOpen] = useState(
    Boolean(
      params.get("direction") ||
        params.get("currency") ||
        params.get("account") ||
        params.get("wallet") ||
        params.get("period") ||
        params.get("review") ||
        params.get("min") ||
        params.get("max"),
    ),
  );
  const firstRender = useRef(true);

  // Push the debounced text box into the URL without stacking history entries.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    const handle = setTimeout(() => {
      setParam("q", text.trim() || null);
    }, 300);
    return () => clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  function setParam(key: string, value: string | null) {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    next.delete("limit");
    router.replace(next.toString() ? `${pathname}?${next}` : pathname, {
      scroll: false,
    });
  }

  const hasAnyFilter = Boolean(
    params.get("q") ||
      params.get("direction") ||
      params.get("currency") ||
      params.get("account") ||
      params.get("wallet") ||
      params.get("period") ||
      params.get("review") ||
      params.get("min") ||
      params.get("max"),
  );

  // An old `?account=<source>` link shows as its wallet; picking one replaces it.
  const selectedWallet = params.get("wallet") ??
    accounts.find((a) => a.sourceId && a.sourceId === params.get("account"))?.id ?? "";

  function setWallet(id: string) {
    const next = new URLSearchParams(params.toString());
    next.delete("account");
    if (id) next.set("wallet", id);
    else next.delete("wallet");
    next.delete("limit");
    router.replace(next.toString() ? `${pathname}?${next}` : pathname, { scroll: false });
  }

  const selectClass =
    "min-h-11 rounded-control border border-border-strong bg-background px-2 py-2 text-sm text-text-primary";

  return (
    <div className="mb-4 flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <input
          type="search"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Search by name, reference or category"
          aria-label="Search transactions"
          className="min-h-11 flex-1 rounded-control border border-border-strong bg-background px-3 py-2 text-sm text-text-primary"
        />
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="min-h-11 shrink-0 rounded-control border border-border-strong px-3 text-sm font-medium text-text-secondary hover:text-text-primary"
        >
          Filters
        </button>
      </div>

      {open && (
        <div className="grid grid-cols-2 gap-2 rounded-card border border-border-subtle bg-surface p-3 sm:grid-cols-3">
          <label className="flex flex-col gap-1 text-xs font-medium text-text-secondary">
            Direction
            <select
              value={params.get("direction") ?? ""}
              onChange={(e) => setParam("direction", e.target.value || null)}
              className={selectClass}
            >
              {DIRECTIONS.map((d) => (
                <option key={d.value} value={d.value}>{d.label}</option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1 text-xs font-medium text-text-secondary">
            Period
            <select
              value={params.get("period") ?? ""}
              onChange={(e) => setParam("period", e.target.value || null)}
              className={selectClass}
            >
              {TRANSACTION_PERIODS.map((p) => (
                <option key={p.value} value={p.value}>{p.label}</option>
              ))}
            </select>
          </label>

          <label className="flex min-h-11 items-center gap-2 self-end text-sm font-medium text-text-secondary">
            <input
              type="checkbox"
              checked={params.get("review") === "1"}
              onChange={(e) => setParam("review", e.target.checked ? "1" : null)}
              className="h-5 w-5"
            />
            To review
          </label>

          <label className="flex flex-col gap-1 text-xs font-medium text-text-secondary">
            Account
            <select
              value={selectedWallet}
              onChange={(e) => setWallet(e.target.value)}
              className={selectClass}
            >
              <option value="">Any account</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>{a.label}</option>
              ))}
            </select>
          </label>

          {currencies.length > 1 && (
            <label className="flex flex-col gap-1 text-xs font-medium text-text-secondary">
              Currency
              <select
                value={params.get("currency") ?? ""}
                onChange={(e) => setParam("currency", e.target.value || null)}
                className={selectClass}
              >
                <option value="">Any</option>
                {currencies.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </label>
          )}

          <label className="flex flex-col gap-1 text-xs font-medium text-text-secondary">
            Min amount (RWF)
            <input
              type="number"
              inputMode="numeric"
              min={0}
              defaultValue={params.get("min") ?? ""}
              onBlur={(e) => setParam("min", e.target.value.trim() || null)}
              className={selectClass}
            />
          </label>

          <label className="flex flex-col gap-1 text-xs font-medium text-text-secondary">
            Max amount (RWF)
            <input
              type="number"
              inputMode="numeric"
              min={0}
              defaultValue={params.get("max") ?? ""}
              onBlur={(e) => setParam("max", e.target.value.trim() || null)}
              className={selectClass}
            />
          </label>
        </div>
      )}

      {hasAnyFilter && (
        <button
          type="button"
          onClick={() => {
            setText("");
            const next = new URLSearchParams(params.toString());
            for (const k of ["q", "direction", "currency", "account", "wallet", "period", "review", "limit", "min", "max"]) {
              next.delete(k);
            }
            router.replace(
              next.toString() ? `${pathname}?${next}` : pathname,
              { scroll: false },
            );
          }}
          className="self-start text-xs font-medium text-accent hover:underline"
        >
          Clear search & filters
        </button>
      )}
    </div>
  );
}
