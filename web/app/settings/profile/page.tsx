import { redirect } from "next/navigation";
import { PageHeader } from "../../../components/PageHeader";
import { ProfileSettingsForm } from "../../../components/ProfileSettingsForm";
import { AvatarEditor } from "../../../components/profile/AvatarEditor";
import { StopSharingCard } from "../../../components/profile/StopSharingCard";
import { getMyAvatar } from "../../../lib/profile/avatar-data";
import { countActiveShares } from "../../../lib/profile/sharing-data";
import { getProfileOnboarding } from "../../../lib/queries";

export const dynamic = "force-dynamic";

// Profile & Preferences (master prompt section 23): edit the name and
// regional defaults after onboarding. Same fields, same server actions as
// /onboarding/profile + /onboarding/preferences - onboarding introduces
// them, Settings manages them.
export default async function ProfileSettingsPage() {
  const profile = await getProfileOnboarding();
  if (!profile) redirect("/login");
  const [me, shares] = await Promise.all([getMyAvatar(), countActiveShares()]);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        backHref="/settings"
        title="Profile & region"
        subtitle="Your name and the regional defaults OneLedger uses for currency, dates, and services."
      />
      {me && (
        <AvatarEditor
          name={me.name}
          email={me.email}
          initial={me.avatar}
          initialPhotoUrl={me.photoUrl}
        />
      )}
      <ProfileSettingsForm
        initial={{
          firstName: profile.firstName,
          lastName: profile.lastName,
          countryCode: profile.countryCode,
          preferredCurrency: profile.preferredCurrency,
          timezone: profile.timezone,
          locale: profile.locale,
        }}
      />
      <StopSharingCard shares={shares} />
    </div>
  );
}
