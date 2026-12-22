import { notFound } from "next/navigation";
import { PageHeader } from "../../../components/PageHeader";
import { getMyCreditSummary, getMyExpiringCredits, isCreditsEnabled } from "../../../lib/credits/server";
import { CREDIT_ORIGINS, ENTRY_LABEL, ORIGIN_LABEL, plural } from "../../../shared/credits";
import { claimWelcomeCredits } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Credits" };

const card = "rounded-card border border-border-subtle bg-surface p-4";
const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Kigali" });

const WELCOME: Record<string, string> = {
  granted: "Your welcome credits have been added.",
  not_offered: "Welcome credits aren't on offer right now.",
  unverified: "Confirm your email address or phone number first, then try again.",
  error: "Something went wrong. Nothing was added. Please try again.",
};

// OneLedger Credits wallet. Read-only except for claiming welcome credits; all balances come from
// the database (my_credit_summary). Hidden unless CREDITS_ENABLED is on.
export default async function CreditsPage({ searchParams }: { searchParams: Promise<{ welcome?: string }> }) {
  if (!isCreditsEnabled()) notFound();
  const params = await searchParams;
  const [summary, expiring] = await Promise.all([getMyCreditSummary(), getMyExpiringCredits()]);
  // The welcome grant is once per person; once it is in the activity the button has done its job.
  const welcomeClaimed = summary?.activity.some((a) => a.note === "Welcome credits") ?? false;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader backHref="/settings" title="Credits" subtitle="For PDF statements, specialized reports and AI assessments." />

      {params.welcome && WELCOME[params.welcome] ? (
        <p role="status" className={`${card} text-sm text-text-primary`}>{WELCOME[params.welcome]}</p>
      ) : null}

      {!summary ? (
        <p className={`${card} text-sm text-text-muted`}>Your credits can’t be shown right now. Please try again later.</p>
      ) : (
        <>
          <section className={card}>
            <p className="text-sm text-text-secondary">Available</p>
            <p className="text-3xl font-semibold tabular-nums text-text-primary" data-testid="credit-balance">{plural(summary.balance)}</p>
            {expiring && expiring.length > 0 ? (
              <ul className="mt-1 flex flex-col gap-0.5 text-sm text-text-muted">
                {expiring.map((e) => (
                  <li key={`${e.origin}-${e.expiresAt}`}>
                    {plural(e.credits)} expire on {formatDate(e.expiresAt)}.
                  </li>
                ))}
                <li>Purchased credits never expire.</li>
              </ul>
            ) : summary.nextExpiry ? (
              <p className="mt-1 text-sm text-text-muted">
                {plural(summary.nextExpiry.credits)} expire on {formatDate(summary.nextExpiry.expiresAt)}. Purchased credits never expire.
              </p>
            ) : null}
            {!summary.enabled ? <p className="mt-2 text-sm text-text-muted">Credits are not in use yet. Nothing is charged.</p> : null}
          </section>

          <section className={card}>
            <h2 className="font-medium text-text-primary">Where they came from</h2>
            <dl className="mt-2 grid grid-cols-[1fr_auto] gap-y-1 text-sm">
              {CREDIT_ORIGINS.map((o) => (
                <div key={o} className="contents">
                  <dt className="text-text-secondary">{ORIGIN_LABEL[o]}</dt>
                  <dd className="text-right tabular-nums text-text-primary">{summary.byOrigin[o] ?? 0}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-2 text-xs text-text-muted">Rewards are used before purchased credits, soonest to expire first.</p>
          </section>

          <section className={card}>
            <h2 className="font-medium text-text-primary">What they pay for</h2>
            <ul className="mt-2 flex flex-col gap-1 text-sm">
              {summary.services.map((s) => (
                <li key={s.service} className="flex justify-between gap-3">
                  <span className="text-text-secondary">{s.label}</span>
                  <span className="tabular-nums text-text-primary">{s.enabled && s.creditCost !== null ? plural(s.creditCost) : "Not offered yet"}</span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-text-muted">
              Your plan may include some of these. You’re only charged when the document is delivered; if it fails, the credits come back.
              Recording transactions and exporting CSV never use credits.
            </p>
          </section>

          {summary.enabled && !welcomeClaimed ? (
            <form action={claimWelcomeCredits}>
              <button type="submit" className="min-h-11 rounded-control border border-border-subtle bg-background px-4 text-sm font-medium text-text-primary">
                Claim welcome credits
              </button>
            </form>
          ) : null}

          <section className={card}>
            <h2 className="font-medium text-text-primary">Activity</h2>
            {summary.activity.length === 0 ? (
              <p className="mt-2 text-sm text-text-muted">Nothing yet.</p>
            ) : (
              <ul className="mt-2 flex flex-col divide-y divide-border-subtle text-sm">
                {summary.activity.map((a) => (
                  <li key={a.id} className="flex justify-between gap-3 py-2">
                    <span className="text-text-primary">
                      {ENTRY_LABEL[a.entryType] ?? a.entryType}
                      {a.service ? ` ${summary.services.find((s) => s.service === a.service)?.label ?? a.service}` : ""}
                      {a.byStaff ? " · by OneLedger" : ""}
                      <span className="block text-xs text-text-muted">{formatDate(a.createdAt)}{a.note ? ` · ${a.note}` : ""}</span>
                    </span>
                    <span className={`tabular-nums ${a.amount > 0 ? "text-money-positive" : "text-text-primary"}`}>{a.amount > 0 ? `+${a.amount}` : a.amount}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <p className="text-xs text-text-muted">
            Credits are for OneLedger services only. They are not money, can’t be transferred or cashed out, and are never needed to record your transactions.
          </p>
        </>
      )}
    </div>
  );
}
