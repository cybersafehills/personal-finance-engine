import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "../../../components/PageHeader";
import { PhoneNumbersManager } from "../../../components/phone/PhoneNumbersManager";
import { StepWizard } from "../../../components/ds/StepWizard";
import { getProfileOnboarding } from "../../../lib/queries";
import { phoneVerificationForSession } from "../../../lib/phone-numbers/gate";
import { smsLocale } from "../../../lib/phone-numbers/words";
import { listPhoneNumbers } from "../../../lib/phone-numbers/service";

export const dynamic = "force-dynamic";

// Optional step between the account questions and product setup.
export default async function OnboardingPhonePage() {
  if (!await phoneVerificationForSession()) redirect("/onboarding");
  const profile = await getProfileOnboarding();
  if (!profile) redirect("/login");
  if (profile.step === "profile" && !profile.firstName.trim()) redirect("/onboarding/profile");
  // Only Rwandan numbers can be verified.
  if (profile.countryCode && profile.countryCode !== "RW") redirect("/onboarding");
  const phones = await listPhoneNumbers().catch(() => null);
  const locale = smsLocale(profile.locale);
  const fr = locale === "fr";

  return (
    <StepWizard steps={fr ? ["Vos informations", "Préférences", "Téléphone"] : ["Your details", "Preferences", "Phone"]} current={2}>
      <PageHeader
        title={fr ? "Vérifiez votre numéro de mobile" : "Verify your mobile number"}
        subtitle={fr ? "OneLedger peut préparer vos achats de crédit et autres paiements." : "It lets OneLedger prepare airtime and other payments for your own phone."}
      />
      {phones ? <PhoneNumbersManager phones={phones} locale={locale} /> : <p role="alert">{fr ? "Impossible de charger vos numéros." : "Could not load your numbers."}</p>}
      <div className="mt-8 border-t border-border-subtle pt-4">
        <Link
          href="/onboarding"
          className={phones?.length
            ? "inline-flex min-h-11 items-center rounded-control bg-accent px-5 text-sm font-semibold text-accent-foreground"
            : "inline-flex min-h-11 items-center text-sm font-medium text-text-secondary underline underline-offset-4"}
        >
          {phones?.length ? (fr ? "Continuer" : "Continue") : (fr ? "Passer cette étape" : "Skip this step")}
        </Link>
      </div>
    </StepWizard>
  );
}
