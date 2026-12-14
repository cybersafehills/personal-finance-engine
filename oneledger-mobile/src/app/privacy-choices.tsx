import { PRIVACY_CHOICES } from "@/features/legal/content";
import { LegalScreen } from "@/features/legal/LegalScreen";

export default function PrivacyChoices() {
  return <LegalScreen document={PRIVACY_CHOICES} other={{ label: "Privacy Policy", route: "/privacy-policy" }} />;
}
