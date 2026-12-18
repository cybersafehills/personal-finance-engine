import { PageHeader } from "../../../components/PageHeader";
import { getActiveWorkspaceId } from "../../../lib/queries";
import { getWorkspacePlanState } from "../../../lib/entitlements/gate";
import { commercialPlanLabel as planLabel } from "../../../shared/growth-profile";
import { MONTHLY_PRICE_USD_CENTS, PLAN_COPY, PUBLIC_PLANS, YEARLY_PRICE_USD_CENTS, formatUsdMonthly, formatUsdYearly, planLabel as tierLabel } from "../../../shared/plans";
import { isCreditsEnabled } from "../../../lib/credits/server";
import { supabaseSession } from "../../../lib/supabase-session-server";
import { parseGrowthProfile } from "../../../shared/growth-profile";
import { dismissOnboardingPlan } from "./actions";

function formatEnd(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "Africa/Kigali",
  });
}

export const dynamic = "force-dynamic";

// Billing & Plan (master prompt section 29). Shows the workspace's real
// stored plan (workspace_plans, ADR 0015). Payment processing is still a
// later phase - there is no self-serve upgrade here yet. Plan-gated
// behaviour must NOT be hardcoded against this copy: it reads the central
// entitlement check (lib/entitlements/gate.ts).
export default async function BillingSettingsPage() {
  const workspaceId = await getActiveWorkspaceId();
  const { plan, trialEndsAt, onTrial, granted } = await getWorkspacePlanState(workspaceId);

  const client = await supabaseSession();
  const { data: { user } } = await client.auth.getUser();
  const { data: saved } = user ? await client.from("onboarding_personalization").select("*").eq("user_id", user.id).maybeSingle() : { data: null };
  const growth = parseGrowthProfile(saved);
  return (
    <div>
      <PageHeader
        backHref="/settings"
        title="Billing & Plan"
        subtitle="This Space's plan and what each plan includes."
      />

      <div className="mb-4 rounded-card border border-border-subtle bg-surface p-4">
        <p className="text-sm font-medium text-text-primary">
          This Space is on the {planLabel(plan)} plan
          {onTrial && !granted ? " (trial)" : ""}.
        </p>
        {granted ? (
          <p className="mt-1 text-sm text-text-primary">
            {granted.earned ? "You earned" : "OneLedger has given this Space"} {planLabel(granted.plan)} free of charge
            {granted.earned ? " through an invitation" : ""}{granted.endsAt ? ` until ${formatEnd(granted.endsAt)}` : ""}. You won’t be charged for it.
          </p>
        ) : null}
        <p className="mt-1 text-sm text-text-muted">
          {onTrial && trialEndsAt
            ? `Your trial runs until ${formatEnd(trialEndsAt)}. `
            : granted ? "" : "Paid plans aren’t available to buy yet. "}
          Your own data, exports, deletion, and account security are never
          behind a plan.
        </p>
      </div>

      {growth?.selection ? <section className="mb-4 rounded-card border border-border-subtle p-4"><h2>Your saved selection</h2><p>{growth.selection.plan === "business" ? "Business" : "Personal"} · {growth.selection.interval === "yearly" ? "Yearly" : "Monthly"}</p><p>This is your interest, not a purchase or active entitlement.</p>{!growth.paywallSeen ? <form action={dismissOnboardingPlan}><button className="min-h-11 underline">Continue with my existing access</button></form> : null}</section> : null}
      {/* The 2027 catalogue: Free, Personal and Business, monthly or yearly. VIP is no longer sold;
          a Space that has it keeps it and sees it named above. Every plan records unlimited
          transactions. */}
      <div className="flex flex-col gap-3">
        {PUBLIC_PLANS.map((id) => <section key={id} className="rounded-card border border-border-subtle bg-surface p-4">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="font-medium text-text-primary">{tierLabel(id)}</h2>
            <span className="tabular-nums text-right text-sm text-text-primary">
              {formatUsdMonthly(MONTHLY_PRICE_USD_CENTS[id])}
              {YEARLY_PRICE_USD_CENTS[id] > 0 ? <span className="block text-text-secondary">or {formatUsdYearly(YEARLY_PRICE_USD_CENTS[id])}</span> : null}
            </span>
          </div>
          <p className="text-sm text-text-secondary">{PLAN_COPY[id].blurb}</p>
          <ul className="mt-2 list-disc pl-5 text-sm text-text-primary">{PLAN_COPY[id].includes.map((line) => <li key={line}>{line}</li>)}</ul>
        </section>)}
        <p className="text-sm text-text-muted">
          Prices are in US dollars. The App Store charges its own local price. Checkout on the web has not launched, and no payment is taken here.
          {isCreditsEnabled() ? <> See <a href="/settings/credits" className="underline">your credits</a> for PDF statements, reports and AI assessments.</> : null}
        </p>
      </div>
    </div>
  );
}
