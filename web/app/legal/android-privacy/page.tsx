import type { Metadata } from "next";

import { PrivacyPolicy } from "../../../components/legal/PrivacyPolicy";

// Kept at this URL because it was given to the Play Console for package
// me.oneledger.companion. It renders the same policy as /legal/privacy (the
// canonical URL). Must resolve without a OneLedger session: `/legal` is in
// PUBLIC_PATHS (web/proxy.ts).
export const metadata: Metadata = {
  title: "OneLedger Privacy Policy",
  description:
    "What OneLedger collects on the web and in the iPhone and Android apps, why, who can see it, and your choices.",
  robots: { index: true, follow: true },
  alternates: { canonical: "/legal/privacy" },
};

export default function AndroidPrivacyPolicyPage() {
  return <PrivacyPolicy />;
}
