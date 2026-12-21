import Link from "next/link";
import { planLabel, type Plan } from "../../shared/plans.ts";

/**
 * A feature that the Space's plan doesn't include: what it is, what it would show, the cheapest
 * plan that has it, and one way to compare plans. Shown in place of the feature, never instead of
 * the user's own data, which stays where it is.
 */
export function LockedFeature({
  title,
  description,
  includes,
  nextPlan,
}: {
  title: string;
  description: string;
  includes: readonly string[];
  nextPlan: Plan | null;
}) {
  return (
    <section aria-labelledby="locked-feature-title" className="rounded-card border border-border-subtle p-5">
      <h2 id="locked-feature-title" className="text-lg font-semibold">{title}</h2>
      <p className="mt-2 text-sm text-text-muted">{description}</p>
      <ul className="mt-4 list-disc space-y-1 pl-5 text-sm">
        {includes.map((item) => <li key={item}>{item}</li>)}
      </ul>
      <p className="mt-4 text-sm text-text-muted">
        {nextPlan ? `Included from the ${planLabel(nextPlan)} plan.` : "Not included in any plan at the moment."}
      </p>
      <Link
        href="/settings/billing"
        className="mt-4 inline-flex min-h-11 items-center rounded-control bg-accent px-4 py-2.5 text-sm font-medium text-accent-foreground"
      >
        See plans
      </Link>
    </section>
  );
}
