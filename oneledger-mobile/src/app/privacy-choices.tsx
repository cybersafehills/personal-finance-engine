import { PRIVACY_CHOICES } from "@/features/legal/content";
import { LegalScreen } from "@/features/legal/LegalScreen";

/** Opened from the Privacy Policy. */
export default function PrivacyChoices() {
  return <LegalScreen document={PRIVACY_CHOICES} />;
}
