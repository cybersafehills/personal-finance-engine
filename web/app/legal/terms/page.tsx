import type { Metadata } from "next";

import { TermsOfUse } from "../../../components/legal/TermsOfUse";

// Public, static, crawlable: the Terms of Use link App Store Connect shows next to the
// subscriptions. The app shows the same text on a page of its own. `/legal` is in PUBLIC_PATHS (web/proxy.ts).
export const metadata: Metadata = {
  title: "OneLedger Terms of Use",
  description: "The terms for using OneLedger and its plans, including how subscriptions, trials, renewal and cancellation work.",
  robots: { index: true, follow: true },
};

export default function TermsPage() {
  return <TermsOfUse />;
}
