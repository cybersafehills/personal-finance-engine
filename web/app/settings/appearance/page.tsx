import Link from "next/link";
import { PageHeader } from "../../../components/PageHeader";
import { PRIMARY_NAV } from "../../../lib/navigation";
import { AppExperienceForm } from "../../../components/app-experience/AppExperienceForm";
import { getAppExperienceState } from "../../../lib/app-experience/state";
import { APP_EXPERIENCE_COPY } from "../../../shared/app-experience";

export const dynamic = "force-dynamic";

export default async function AppearanceSettingsPage() {
  const experience = await getAppExperienceState();
  return (
    <div>
      <PageHeader
        backHref="/settings"
        title="Appearance and navigation"
        subtitle="Where OneLedger opens and how its shell is laid out"
      />

      {experience.featureEnabled && experience.payAvailable ? (
        <section
          id="app-experience"
          aria-labelledby="app-experience-title"
          className="mb-4 scroll-mt-20 rounded-card border border-border-subtle bg-surface p-4"
        >
          <h2 id="app-experience-title" className="text-sm font-medium text-text-primary">
            {APP_EXPERIENCE_COPY.settingTitle}
          </h2>
          <div className="mt-3">
            <AppExperienceForm
              selected={experience.selected}
              scope={experience.source === "device" ? "device" : "account"}
              fallbackReason={experience.fallbackReason}
            />
          </div>
          <p className="mt-3 text-xs text-text-muted">{APP_EXPERIENCE_COPY.handoff}</p>
        </section>
      ) : null}

      <section className="rounded-card border border-border-subtle bg-surface p-4">
        <h2 className="text-sm font-medium text-text-primary">Navigation</h2>
        <p className="mt-1 text-sm text-text-muted">
          OneLedger&rsquo;s primary navigation follows the financial
          lifecycle and is the same on every device:
        </p>
        <ol className="mt-3 flex flex-col gap-1.5 text-sm text-text-primary">
          {PRIMARY_NAV.map((item, i) => (
            <li key={item.key} className="flex items-baseline gap-2">
              <span className="text-xs text-text-muted">{i + 1}.</span>
              <Link href={item.href} className="font-medium hover:underline">
                {item.label}
              </Link>
            </li>
          ))}
          <li className="flex items-baseline gap-2">
            <span className="text-xs text-text-muted">
              {PRIMARY_NAV.length + 1}.
            </span>
            <span className="font-medium">More</span>
            <span className="text-xs text-text-muted">
              &mdash; categories, reports, connected sources, Space
              settings, your account, and advanced tools
            </span>
          </li>
        </ol>
        <p className="mt-3 text-xs text-text-muted">
          Reordering the primary navigation is no longer a per-account
          setting &mdash; the lifecycle order is fixed so guidance and help
          can rely on it.
        </p>
      </section>
    </div>
  );
}
