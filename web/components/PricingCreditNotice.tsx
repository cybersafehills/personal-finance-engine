import Link from "next/link";
import { getActiveWorkspaceId } from "../lib/queries";
import { getPricingCredits } from "../lib/pricing-credits";
import { CREDIT_LABELS, friendCreditsNote, type CreditKind } from "../shared/pricing-policy";

export async function PricingCreditNotice({ kind }: { kind: CreditKind }) {
  const workspaceId = await getActiveWorkspaceId();
  const data = workspaceId ? await getPricingCredits(workspaceId) : null;
  if (!data?.enforced || !data.credits[kind]) return null;
  const credit = data.credits[kind];
  return <div className="mb-3 rounded-card border border-border-subtle p-3 text-sm">
    <p>{CREDIT_LABELS[kind]}: {credit.remaining} / {credit.limit} credits remaining{friendCreditsNote(data)}</p>
    <p className="text-text-muted">Refreshes {new Date(data.refresh_at).toLocaleDateString("en-US", { timeZone: "UTC" })}. <Link href="/settings/billing" className="font-medium text-accent">View plan and allowances</Link></p>
  </div>;
}
