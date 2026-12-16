import Link from "next/link";
import { requireSession } from "../../../../../lib/console/access";
import { can } from "../../../../../lib/console/permissions";
import { PRESETS } from "../../../../../lib/console/referrals";
import { ErrorState, PageHeader, ghostButtonCls } from "../../../../../components/ui/primitives";
import { CampaignForm } from "../CampaignForm";

export const metadata = { title: "New referral campaign" };

export default async function NewCampaignPage({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const session = await requireSession();
  const { from } = await searchParams;
  const preset = PRESETS.find((p) => p.key === from) ?? PRESETS[0];
  return <>
    <PageHeader title="New referral campaign" subtitle="Saved as a draft. Nobody sees it until the Platform Owner starts it." actions={<Link href="/platform/referrals" className={ghostButtonCls}>Cancel</Link>} />
    {!can(session.access, "manage_referrals") ? <ErrorState message="Your role does not allow this action." /> : <>
      <nav aria-label="Start from" className="mb-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {PRESETS.map((p) => <Link key={p.key} href={`/platform/referrals/new?from=${p.key}`} aria-current={p.key === preset.key ? "true" : undefined}
          className={`rounded-card border p-3 text-sm ${p.key === preset.key ? "border-accent bg-surface-muted" : "border-border bg-surface hover:border-border-strong"}`}>
          <span className="block font-medium">{p.label}</span><span className="block text-xs text-text-3">{p.hint}</span>
        </Link>)}
      </nav>
      <CampaignForm key={preset.key} initial={preset.values} started={false} />
    </>}
  </>;
}
