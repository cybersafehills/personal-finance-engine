import { PRIVACY_POLICY } from "@/features/legal/content";
import { LegalScreen } from "@/features/legal/LegalScreen";

export default function PrivacyPolicy() {
  return <LegalScreen document={PRIVACY_POLICY} other={{ label: "Privacy choices", route: "/privacy-choices" }} />;
}
