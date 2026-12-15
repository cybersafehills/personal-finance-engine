"use client";

import Link from "next/link";
import type { HomeWalletCard } from "../../lib/wallets/home-wallets";
import { WalletLogo } from "../brand/ProviderLogo";
import { usePrivacy } from "../PrivacyProvider";

/** Each wallet's own balance, at the foot of Home. Follows the balance eye. */
export function WalletStrip({ cards }: { cards: HomeWalletCard[] }) {
  const { isBalanceMasked } = usePrivacy();
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {cards.map((c) => (
        <li key={c.id}>
          <Link
            href={`/wallets/${c.id}`}
            className="flex h-full flex-col gap-1 rounded-control border border-border-subtle p-3 hover:bg-background"
          >
            <span className="flex items-center gap-2">
              {/* Taller than the text, without making the row taller. */}
              <span className="-my-1 inline-flex shrink-0"><WalletLogo provider={c.provider} name={c.name} size={26} /></span>
              <span className="truncate text-sm font-medium text-text-primary">{c.name}</span>
            </span>
            <span className="truncate text-base font-semibold tabular-nums text-text-primary">
              {isBalanceMasked ? "••••••" : c.amountText ?? "—"}
            </span>
            <span className="text-xs text-text-muted">{c.statusLabel}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
