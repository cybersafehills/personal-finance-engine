import type { Metadata } from "next";

import { PrivacyPolicy } from "../../../components/legal/PrivacyPolicy";

// Public, static, crawlable: the "Privacy policy" URL in both stores.
// `/legal` is in PUBLIC_PATHS (web/proxy.ts).
export const metadata: Metadata = {
  title: "OneLedger Privacy Policy",
  description:
    "What OneLedger collects on the web and in the iPhone and Android apps, why, who can see it, and your choices.",
  robots: { index: true, follow: true },
};

export default function PrivacyPolicyPage() {
  return <PrivacyPolicy />;
}
