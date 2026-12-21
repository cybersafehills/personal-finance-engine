import { amountText } from "@/features/bills/server-words";
import { liveTable } from "@/features/spaces/live-words";
import { getMessages } from "@/i18n/messages";
import { formatDateTime } from "@/lib/kigali-time";
import { cleanAmountText } from "@/lib/money";

import type { BalanceReason, BalanceStatus, Wallet } from "./types";

const STATUSES: readonly BalanceStatus[] = ["confirmed", "estimated", "stale", "unavailable"];

// The tables below are read when used, so they follow the chosen language.
export const STATUS_LABEL: Record<BalanceStatus, string> = liveTable(STATUSES, (w, status) => w.wallets.status[status]);

export const STATUS_VARIANT: Record<BalanceStatus, "positive" | "accent" | "attention" | "neutral"> = {
  confirmed: "positive",
  estimated: "accent",
  stale: "attention",
  unavailable: "neutral",
};

/** What each label means, in plain words (shown under the balance). */
export const STATUS_MEANING: Record<BalanceStatus, string> = liveTable(STATUSES, (w, status) => w.wallets.meaning[status]);

export const reasonText = (r: BalanceReason): string => getMessages().spaces.wallets.reason[r];

/** "RWF 78,900" or "No balance yet" - a number only when the status supports one. */
export function balanceText(w: Wallet): string {
  return w.balance.amountMinor === null ? getMessages().spaces.wallets.noBalance : amountText(w.balance.amountMinor, w.currency);
}

export function asOfText(w: Wallet): string | null {
  return w.balance.asOf ? getMessages().spaces.wallets.asOf(formatDateTime(w.balance.asOf)) : null;
}

/** Provider names by id; an unknown id reads as undefined, so callers keep their own fallback. */
export const PROVIDER_LABEL: Record<string, string> = liveTable(
  ["mtn_momo", "airtel_money", "bank", "card", "cash", "other"] as const,
  (w, provider) => w.wallets.provider[provider],
);

/** Typed amount -> minor units for recording a balance; null when not a plain non-negative number. */
export function parseBalanceInput(text: string, decimals: number): bigint | null {
  const cleaned = cleanAmountText(text);
  const m = /^(\d+)(?:\.(\d+))?$/.exec(cleaned);
  if (!m) return null;
  const frac = (m[2] ?? "").padEnd(decimals, "0").slice(0, decimals);
  if ((m[2] ?? "").length > decimals && /[1-9]/.test((m[2] ?? "").slice(decimals))) return null; // never silently round a balance
  return BigInt(m[1] + frac);
}
