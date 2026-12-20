import { getPricingCredits } from "../../../lib/pricing-credits";
import { CREDIT_LABELS, COUNT_LABELS, PRICING_POLICY, publicPlanForStored, friendCreditsLine } from "../../../shared/pricing-policy";
import { PageHeader } from "../../../components/PageHeader";
import { getActiveWorkspaceId } from "../../../lib/queries";
import { getWorkspacePlanState } from "../../../lib/entitlements/gate";
import { commercialPlanLabel as planLabel } from "../../../shared/growth-profile";
import { PUBLIC_PLANS, priceUsdCents, formatUsd, INTERVALS, offeredIntervals } from "../../../../marketing/src/data/plans";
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
  const balances = workspaceId ? await getPricingCredits(workspaceId) : null;
  const policy = PRICING_POLICY[publicPlanForStored(plan)];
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

      <section className="mb-4 rounded-card border border-border-subtle p-4">
        <h2 className="font-medium">Your monthly credits</h2>
        {balances?.enforced ? <p className="text-sm text-text-muted">Refreshes {formatEnd(balances.refresh_at)}</p> : <p className="text-sm text-text-muted">Plan allowances</p>}
        <dl className="mt-3 space-y-2">{(Object.keys(CREDIT_LABELS) as (keyof typeof CREDIT_LABELS)[]).map(kind => <div key={kind} className="flex justify-between gap-3"><dt>{CREDIT_LABELS[kind]}</dt><dd>{balances?.enforced && balances.credits[kind] ? `${balances.credits[kind].remaining} / ${balances.credits[kind].limit} left` : policy.credits[kind]}</dd></div>)}</dl>
        {friendCreditsLine(balances) ? <p className="mt-2 text-sm text-text-muted">{friendCreditsLine(balances)}</p> : null}
        <h3 className="mt-4 font-medium">Active resource allowances</h3>
        <dl className="mt-2 space-y-2">{(Object.keys(COUNT_LABELS) as (keyof typeof COUNT_LABELS)[]).map(kind => <div key={kind} className="flex justify-between gap-3"><dt>{COUNT_LABELS[kind]}</dt><dd>{policy.counts[kind] ?? "Unlimited"}</dd></div>)}</dl>
      </section>
      {growth?.selection ? <section className="mb-4 rounded-card border border-border-subtle p-4"><h2>Your saved selection</h2><p>{PUBLIC_PLANS.find(p => p.id === growth.selection?.plan)?.name} · {INTERVALS[growth.selection.interval].label} · {formatUsd(priceUsdCents(growth.selection.plan, growth.selection.interval) ?? priceUsdCents(growth.selection.plan, "monthly")!)}</p><p>This is your interest, not a purchase or active entitlement.</p>{!growth.paywallSeen ? <form action={dismissOnboardingPlan}><button className="min-h-11 underline">Continue with my existing access</button></form> : null}</section> : null}
      <div className="flex flex-col gap-3">
        {PUBLIC_PLANS.map(p => <section key={p.id} className="rounded-card border border-border-subtle bg-surface p-4">
          <h2 className="font-medium">{p.name}</h2><p>{p.tagline}</p>
          <ul>{p.id === "free" ? <li>$0/month · 1 wallet · budgets and goals require Personal</li> : offeredIntervals(p.id).map(interval => <li key={interval}>{INTERVALS[interval].label}: {formatUsd(priceUsdCents(p.id, interval)!)} per {INTERVALS[interval].unit}</li>)}</ul>
          <dl className="mt-2 space-y-1 text-sm">{(["wallets","budgets","goals"] as const).map(kind => <div key={kind} className="flex justify-between"><dt>{COUNT_LABELS[kind]}</dt><dd>{PRICING_POLICY[p.id].counts[kind] ?? "Unlimited"}</dd></div>)}{(Object.keys(CREDIT_LABELS) as (keyof typeof CREDIT_LABELS)[]).map(kind => <div className="flex justify-between" key={kind}><dt>{CREDIT_LABELS[kind]} / month</dt><dd>{PRICING_POLICY[p.id].credits[kind]}</dd></div>)}</dl>
          {p.id !== "free" ? <p className="mt-2 text-sm text-text-muted">Checkout has not launched. No payment is taken here.</p> : null}
        </section>)}
      </div>
    </div>
  );
}
