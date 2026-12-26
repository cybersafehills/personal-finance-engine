import Link from "next/link";
import { notFound } from "next/navigation";
import { DashboardTransactionItem } from "../../../components/DashboardTransactionItem";
import { EmptyState } from "../../../components/EmptyState";
import { HomeSection } from "../../../components/home/HomeSection";
import { InsightAmount } from "../../../components/insights/InsightAmount";
import { PageHeader } from "../../../components/PageHeader";
import { SenderPhotosScope } from "../../../components/transfer-photos/SenderPhotosScope";
import { WalletCard } from "../../../components/wallets/WalletCard";
import { formatZonedDateTime } from "../../../lib/format";
import { getWalletMonth } from "../../../lib/home/home-insights";
import { balanceCodeFor, loadAppSettings } from "../../../lib/app-content";
import { isOneLedger3FlagEnabled } from "../../../lib/oneledger3-flags";
import { getActiveWorkspaceId, getTransactions } from "../../../lib/queries";
import { supabaseSession } from "../../../lib/supabase-session-server";
import { isValidReportTimezone } from "../../../lib/timezones";
import { loadEnteredBalances, loadWallets } from "../../../lib/wallets/wallets-data";

export const dynamic = "force-dynamic";

const RECENT = 10;

// One wallet, as on the phone: its balance, this month, and its own activity.
export default async function WalletPage({ params }: PageProps<"/wallets/[id]">) {
  const { id } = await params;
  const workspaceId = await getActiveWorkspaceId();
  if (!workspaceId || !isOneLedger3FlagEnabled(process.env, "BALANCE_PROVENANCE", workspaceId)) {
    notFound();
  }
  const supabase = await supabaseSession();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) notFound();

  // Only wallets of the active Space: any other id reads as not found.
  const wallet = (await loadWallets(supabase, workspaceId)).find((w) => w.id === id);
  if (!wallet) {
    return (
      <div>
        <PageHeader title="Wallet" backHref="/wallets" backLabel="Wallets" />
        <EmptyState
          title="Wallet not found in this Space"
          description="Choose a wallet from your current Space."
        />
      </div>
    );
  }

  const [{ data: profile }, entered, month, activity, content] = await Promise.all([
    supabase.from("profiles").select("timezone").eq("id", user.id).maybeSingle(),
    loadEnteredBalances(supabase, workspaceId),
    getWalletMonth(wallet.id, wallet.currency),
    getTransactions({ accountId: wallet.id, limit: RECENT }),
    loadAppSettings(supabase),
  ]);
  const profileTz = typeof profile?.timezone === "string" ? profile.timezone : "";
  const tz = isValidReportTimezone(profileTz) ? profileTz : "Africa/Kigali";

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={wallet.name}
        subtitle={`${wallet.currency}${wallet.isPrimary ? " · Default on Home" : ""}`}
        backHref="/wallets"
        backLabel="Wallets"
        action={
          <Link
            href={`/transactions/new?wallet=${wallet.id}`}
            className="inline-flex min-h-11 w-fit items-center rounded-control border border-border-strong px-4 text-sm font-medium text-text-primary hover:bg-background"
          >
            Add transaction
          </Link>
        }
      />

      <WalletCard
        w={wallet}
        checkCode={balanceCodeFor(content, wallet.provider)}
        tz={tz}
        entered={entered.filter((o) => o.accountId === wallet.id)}
        insightsEnabled={month !== null}
        recordOpen={wallet.balance.status === "unavailable"}
        onOwnPage
      />

      {month !== null && (
        <HomeSection title="This wallet · This month">
          {month.state === "error" ? (
            <p role="alert" className="text-sm text-text-secondary">
              We couldn’t total this month. Reload the page to try again.
            </p>
          ) : (
            <dl className="grid grid-cols-2 gap-3">
              {[["Money in", month.inText], ["Money out", month.outText]].map(([label, text]) => (
                <div key={label} className="flex flex-col gap-1">
                  <dt className="text-xs text-text-muted">{label}</dt>
                  <dd className="text-base font-semibold">
                    <InsightAmount kind="balance" text={text} />
                  </dd>
                </div>
              ))}
            </dl>
          )}
          <p className="mt-2 text-xs text-text-muted">Settled activity only. Internal transfers excluded.</p>
        </HomeSection>
      )}

      <HomeSection
        title="Wallet activity"
        action={{ href: `/transactions?wallet=${wallet.id}`, label: "View all" }}
      >
        {activity.length === 0 ? (
          <p className="text-sm text-text-muted">No transactions recorded for this wallet yet.</p>
        ) : (
          <SenderPhotosScope transactions={activity}>
            <ul className="-mx-3 flex flex-col">
              {activity.map((t) => (
                <li key={t.id}>
                  <DashboardTransactionItem transaction={t} showDate />
                </li>
              ))}
            </ul>
          </SenderPhotosScope>
        )}
      </HomeSection>

      <p className="text-xs text-text-muted">
        {wallet.latestTxnAt
          ? `Latest recorded activity: ${formatZonedDateTime(wallet.latestTxnAt, tz)}`
          : "No recorded activity yet"}
      </p>
    </div>
  );
}
