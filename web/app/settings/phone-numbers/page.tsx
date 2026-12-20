import { notFound } from "next/navigation";
import { PageHeader } from "../../../components/PageHeader";
import { PhoneNumbersManager } from "../../../components/phone/PhoneNumbersManager";
import { isPhoneVerificationEnabled } from "../../../lib/phone-numbers/gate";
import { listPhoneNumbers } from "../../../lib/phone-numbers/service";

export const dynamic = "force-dynamic";

export default async function PhoneNumbersPage() {
  if (!isPhoneVerificationEnabled()) notFound();
  return (
    <div>
      <PageHeader
        title="Phone numbers"
        subtitle="Your primary number is the phone you make transactions from."
        backHref="/settings"
        backLabel="Settings"
      />
      <PhoneNumbersManager phones={await listPhoneNumbers()} />
    </div>
  );
}
