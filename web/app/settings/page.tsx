import Link from "next/link";
import { PageHeader } from "../../components/PageHeader";
import { getActiveWorkspaceId, getProfileOnboarding, getUserWorkspaces } from "../../lib/queries";
import { isSpacesEnabled } from "../../lib/spaces/gate";
import { phoneVerificationForSession } from "../../lib/phone-numbers/gate";
import { isSurfaceVisible } from "../../lib/experience-mode";
import {
  isBusinessSurfacesEnabled,
  resolveExperienceMode,
} from "../../lib/experience-mode/gate";
import { visibleSettingsGroups } from "../../lib/settings-navigation";
import { COMPANY_LINE, CONTACT_EMAIL } from "../../shared/company";
import { ExperienceDiscoveryCard } from "../../components/app-experience/ExperienceDiscoveryCard";
import { experienceDiscoveryVisible, getAppExperienceState } from "../../lib/app-experience/state";

export const dynamic = "force-dynamic";

// The Settings home. Rendered straight from lib/settings-navigation.ts -
// seven named groups, each with a one-line purpose, so a user can see the
// whole shape of Settings at a glance (master prompt section 110). Rows
// deep-link to the existing pages; this page owns only the grouping and
// the visibility filter (experience mode + Spaces flag).
export default async function SettingsPage() {
  const [activeWorkspaceId, workspaces] = await Promise.all([
    getActiveWorkspaceId(),
    getUserWorkspaces(),
  ]);
  const french = (await getProfileOnboarding())?.locale === "fr";
  const experienceMode = resolveExperienceMode(activeWorkspaceId, workspaces);
  const businessEnabled = isBusinessSurfacesEnabled(activeWorkspaceId);
  const experience = await getAppExperienceState();
  const showExperienceGuide = experienceDiscoveryVisible(experience, "settings");

  const groups = visibleSettingsGroups({
    spacesEnabled: isSpacesEnabled(activeWorkspaceId),
    phoneVerificationEnabled: await phoneVerificationForSession().catch(() => false),
    surfaceVisible: (surface) =>
      isSurfaceVisible(experienceMode, surface, { businessEnabled }),
  });

  return (
    <div>
      <PageHeader
        title="Settings"
        subtitle="Your profile, accounts, Spaces, and how OneLedger works for you."
      />

      {showExperienceGuide ? <ExperienceDiscoveryCard surface="settings" /> : null}
      {process.env.SUPPORT_ENABLED === "true" ? (
        <Link href="/settings/support" className="mb-2 block min-h-11 text-accent underline">Help &amp; support</Link>
      ) : null}
      {process.env.CREDITS_ENABLED === "true" ? (
        <Link href="/settings/credits" className="mb-2 block min-h-11 text-accent underline">Credits</Link>
      ) : null}
      {process.env.REFERRALS_ENABLED === "true" ? (
        <Link href="/settings/referrals" className="mb-5 block min-h-11 text-accent underline">Invite friends</Link>
      ) : null}
      <div className="flex flex-col gap-6">
        {groups.map((group) => (
          <section key={group.key} className="flex flex-col gap-2">
            <div>
              <h2 className="text-sm font-semibold text-text-primary">
                {group.title}
              </h2>
              <p className="text-xs text-text-muted">{group.description}</p>
            </div>
            <ul className="flex flex-col gap-2">
              {group.rows.map((row) => (
                <li key={row.href}>
                  <Link
                    href={row.href}
                    className="flex flex-col gap-0.5 rounded-card border border-border-subtle bg-surface p-4 transition-colors hover:bg-background focus-visible:bg-background"
                  >
                    <span className="text-sm font-medium text-text-primary">
                      {french && row.href === "/settings/phone-numbers" ? "Numéros de mobile" : row.label}
                    </span>
                    <span className="text-sm text-text-muted">
                      {french && row.href === "/settings/phone-numbers" ? "Les numéros vérifiés avec lesquels vous effectuez vos transactions." : row.description}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <p className="mt-8 text-center text-sm text-text-muted">
        Need help? <a className="text-text-primary underline" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
      </p>
      <p className="mt-2 text-center text-xs text-text-muted">{COMPANY_LINE}</p>
    </div>
  );
}
