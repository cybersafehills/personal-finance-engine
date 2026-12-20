import Link from "next/link";
import { redirect } from "next/navigation";

import { Badge } from "../../components/Badge";
import { EmptyState } from "../../components/EmptyState";
import { PageHeader } from "../../components/PageHeader";
import { QuickTransfer } from "../../components/home/QuickTransfer";
import { OpenPayLauncherButton } from "../../components/app-experience/OpenPayLauncherButton";
import { getHomeQuickContacts } from "../../lib/home/quick-contacts-data";
import {
  isAssistedPayEnabled,
  isPayServicesEnabled,
  isPaymentIntentSurfaceEnabled,
  isUssdDirectoryEnabled,
} from "../../lib/pay/gate";
import { getPaymentActivity } from "../../lib/pay/intents";
import { statusLabel, statusTone } from "../../lib/pay/state";
import { getActiveWorkspaceId, getUiPreferences } from "../../lib/queries";
import { messages } from "../../lib/ussd/messages";
import { APP_EXPERIENCE_COPY } from "../../shared/app-experience";
import { phoneVerificationForSession } from "../../lib/phone-numbers/gate";
import { listPhoneNumbers } from "../../lib/phone-numbers/service";

export const dynamic = "force-dynamic";

const RECENT = 5;
const TONE_VARIANT = { positive: "positive", attention: "attention", neutral: "neutral" } as const;

// Pay as a page: Express's start screen on the web (docs/app-experiences/04).
// The same actions as the Pay launcher - each links to the existing flow,
// which asks for every detail and the person's own confirmation - plus the
// people they pay and their recent payments with honest status labels. Nothing
// here pays anything. Reaching it never changes the saved App Experience.
export default async function PayHomePage() {
  const workspaceId = await getActiveWorkspaceId();
  // Pay off for this Space: back to Home. proxy.ts only redirects once per
  // browser session, so this can never loop.
  if (!isPayServicesEnabled(workspaceId)) redirect("/");

  const t = messages().pay;
  const assisted = isAssistedPayEnabled(workspaceId);
  const directory = isUssdDirectoryEnabled(workspaceId);
  const activityOn = isPaymentIntentSurfaceEnabled(workspaceId);
  const phoneCheck = await phoneVerificationForSession().catch(() => false);
  const [prefs, contacts, activity, phones] = await Promise.all([
    getUiPreferences(),
    assisted ? getHomeQuickContacts() : Promise.resolve(null),
    activityOn ? getPaymentActivity({ limit: RECENT }) : Promise.resolve([]),
    phoneCheck ? listPhoneNumbers().catch(() => []) : Promise.resolve([]),
  ]);
  const masked = prefs.privacyMode;

  const actions: { type: string; label: string }[] = [
    { type: "pay_person", label: t.primary.person },
    { type: "pay_merchant", label: t.primary.merchant },
    { type: "pay_bill", label: t.primary.bill },
    { type: "buy_electricity", label: t.primary.electricity },
    { type: "buy_airtime", label: t.primary.airtime },
    { type: "government", label: t.primary.government },
  ];

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Pay"
        subtitle="Prepare a payment or find a USSD code."
        action={<OpenPayLauncherButton />}
      />

      {phoneCheck && phones.length === 0 ? (
        <Link
          href="/settings/phone-numbers"
          className="flex min-h-14 flex-col justify-center rounded-card border border-border-subtle bg-surface px-4 py-3 text-sm hover:border-accent focus-visible:border-accent"
        >
          <span className="font-medium text-text-primary">Add your mobile number</span>
          <span className="text-xs text-text-muted">Verify the phone you pay with.</span>
        </Link>
      ) : null}

      <section aria-labelledby="pay-actions" className="flex flex-col gap-2">
        <h2 id="pay-actions" className="text-sm font-semibold text-text-primary">Payments and services</h2>
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {actions.map((a) => (
            <li key={a.type}>
              {assisted ? (
                <Link
                  href={`/pay/new/${a.type}`}
                  className="flex min-h-14 items-center rounded-card border border-border-subtle bg-surface px-4 text-sm font-medium text-text-primary hover:border-accent focus-visible:border-accent"
                >
                  {a.label}
                </Link>
              ) : (
                <span
                  aria-disabled="true"
                  className="flex min-h-14 flex-col justify-center rounded-card border border-border-subtle bg-surface px-4 text-sm text-text-muted"
                >
                  {a.label}
                  <span className="text-xs">Coming later</span>
                </span>
              )}
            </li>
          ))}
        </ul>
        {directory ? (
          <Link
            href="/pay/ussd"
            className="flex min-h-11 items-center justify-between rounded-control bg-accent px-4 text-sm font-medium text-accent-foreground"
          >
            {t.secondary.ussd} <span aria-hidden="true">→</span>
          </Link>
        ) : null}
      </section>

      {contacts && contacts.length ? (
        <section aria-label="People you pay">
          <QuickTransfer contacts={contacts} />
        </section>
      ) : null}

      {activityOn ? (
        <section aria-labelledby="pay-recent" className="rounded-card border border-border-subtle bg-surface p-4">
          <div className="flex items-center justify-between">
            <h2 id="pay-recent" className="text-sm font-semibold text-text-primary">Recent payments</h2>
            <Link href="/pay/activity" className="text-sm font-medium text-accent">All activity</Link>
          </div>
          {activity.length === 0 ? (
            <EmptyState title="No payments yet" description="Payments you prepare from Pay show up here." />
          ) : (
            <ul>
              {activity.map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-3 border-b border-border-subtle py-3 last:border-b-0">
                  <Link href={`/pay/${i.id}`} className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-text-primary">
                      {i.recipient_name ?? i.merchant_code ?? i.meter_number ?? "Payment"}
                    </span>
                    <span className="text-xs text-text-muted">{new Date(i.created_at).toLocaleDateString("en-RW")}</span>
                  </Link>
                  {masked ? (
                    <span className="text-sm font-semibold text-text-muted" aria-label="Amount hidden">••••••</span>
                  ) : (
                    <span className="text-sm tabular-nums text-text-primary">
                      {(i.currency === "RWF" ? i.amount_minor : i.amount_minor / 100).toLocaleString("en-RW")} {i.currency}
                    </span>
                  )}
                  <Badge variant={TONE_VARIANT[statusTone(i)]}>{statusLabel(i)}</Badge>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      <p className="text-xs text-text-muted">{APP_EXPERIENCE_COPY.handoff}</p>
      <Link href="/" className="min-h-11 text-sm font-medium text-accent underline">Go to your dashboard</Link>
    </div>
  );
}
