import { notFound } from "next/navigation";
import { PageHeader } from "../../../components/PageHeader";
import { PhoneNumbersManager } from "../../../components/phone/PhoneNumbersManager";
import { phoneVerificationForSession } from "../../../lib/phone-numbers/gate";
import { getProfileOnboarding } from "../../../lib/queries";
import { smsLocale } from "../../../lib/phone-numbers/words";
import { listPhoneNumbers } from "../../../lib/phone-numbers/service";

export const dynamic = "force-dynamic";

export default async function PhoneNumbersPage() {
  if (!await phoneVerificationForSession()) notFound();
  const locale = smsLocale((await getProfileOnboarding())?.locale);
  const fr = locale === "fr";
  const phones = await listPhoneNumbers().catch(() => null);
  return (
    <div>
      <PageHeader
        title={fr ? "Numéros de mobile" : "Phone numbers"}
        subtitle={fr ? "Votre numéro principal sert à préparer vos transactions." : "Your primary number is the phone you make transactions from."}
        backHref="/settings"
        backLabel={fr ? "Paramètres" : "Settings"}
      />
      {phones ? <PhoneNumbersManager phones={phones} locale={locale} /> : <p role="alert">{fr ? "Impossible de charger vos numéros. Actualisez la page." : "Could not load your numbers. Refresh this page."}</p>}
    </div>
  );
}
