"use client";

import { usePay } from "../pay/PayProvider";

/** Opens the existing Pay launcher (Scan to pay, requests and the rest) from the Pay page. */
export function OpenPayLauncherButton() {
  const { enabled, openPay } = usePay();
  if (!enabled) return null;
  return (
    <button type="button" onClick={openPay} className="min-h-11 rounded-control border border-border-subtle px-4 text-sm font-medium text-text-primary">
      More ways to pay
    </button>
  );
}
