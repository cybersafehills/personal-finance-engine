"use client";

import type { ReactNode } from "react";
import { usePrivacy } from "./PrivacyProvider";

/**
 * Anything that would give an amount away: the figure itself, a sentence
 * holding it, a bar or chart drawn from it. In full privacy mode the children
 * are not put in the DOM. `kind="balance"` also honours the hide-balance eye,
 * like the Home balance card.
 */
export function Sensitive({
  children,
  kind = "amount",
  fallback = <span className="text-text-muted" aria-label="Amount hidden">••••••</span>,
}: {
  children: ReactNode;
  kind?: "amount" | "balance";
  fallback?: ReactNode;
}) {
  const { isDashboardMasked, isBalanceMasked } = usePrivacy();
  return <>{(kind === "balance" ? isBalanceMasked : isDashboardMasked) ? fallback : children}</>;
}
