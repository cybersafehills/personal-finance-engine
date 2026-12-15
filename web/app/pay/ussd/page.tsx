import Link from "next/link";
import { FavouriteOrder } from "../../../components/ussd/DirectoryPreferences";
import { PageHeader } from "../../../components/PageHeader";
import { EmptyState } from "../../../components/EmptyState";
import { Badge } from "../../../components/Badge";
import { DirectoryControls } from "../../../components/ussd/DirectoryControls";
import { ServiceCodeRow } from "../../../components/ussd/ServiceCodeRow";
import { getActiveWorkspaceId } from "../../../lib/queries";
import { isUssdDirectoryEnabled } from "../../../lib/pay/gate";
import { messages } from "../../../lib/ussd/messages";
import {
  getActiveProviders,
  getFavouriteCodeIds,
  getFavourites,
  getRecentServices,
  getFrequentServices,
  getServiceDirectory,
} from "../../../lib/ussd/queries";
import {
  getPublishedNetworks,
  searchPaymentNetworks,
} from "../../../lib/directory/public-queries";
import { trackDirectoryEvent } from "../../../lib/directory/analytics";

export const dynamic = "force-dynamic";

const t = messages().ussd;

export default async function UssdDirectoryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const workspaceId = await getActiveWorkspaceId();
  if (!isUssdDirectoryEnabled(workspaceId)) {
    return (
      <div>
        <PageHeader title={t.title} />
        <EmptyState
          title={messages().pay.disabledTitle}
          description={messages().pay.disabledBody}
        />
      </div>
    );
  }

  const sp = await searchParams;
  const query = typeof sp.q === "string" ? sp.q : undefined;
  const category = typeof sp.category === "string" ? sp.category : undefined;
  const providerSlug = typeof sp.provider === "string" ? sp.provider : undefined;
  const filtered = Boolean(query || category || providerSlug);

  const [codes, providers, favouriteIds, favourites, recent, frequent, networks] = await Promise.all([
    getServiceDirectory({ query, category, providerSlug }),
    getActiveProviders(),
    getFavouriteCodeIds(),
    getFavourites(),
    getRecentServices(6),
    getFrequentServices(),
    query ? searchPaymentNetworks(query) : getPublishedNetworks(),
  ]);

  if (query) {
    trackDirectoryEvent("directory_search", {
      q: query,
      results: codes.length + networks.length,
    });
  }

  return (
    <div>
      <PageHeader title={t.title} subtitle={t.subtitle} backHref="/" backLabel="Home" />

      <DirectoryControls providers={providers} serviceCount={codes.length} />
      <Link href="/pay/suggest?type=new_service" className="my-4 inline-flex min-h-11 items-center text-sm text-accent underline">Request a missing service</Link>

      {/* Once a provider is chosen, go straight to what it offers. */}
      {networks.length > 0 && !providerSlug && (
        <section className="mb-5">
          <h2 className="mb-2 text-sm font-semibold text-text-secondary">Payment networks</h2>
          <ul className="flex flex-col gap-2">
            {networks.map((n) => (
              <li key={n.slug}>
                <Link
                  href={`/pay/networks/${n.slug}`}
                  className="flex items-center gap-3 rounded-control border border-border-subtle bg-surface px-4 py-3 transition-colors hover:border-accent hover:bg-background active:bg-background"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-text-primary">{n.canonical_name}</span>
                      <Badge variant="accent">Network</Badge>
                    </div>
                    <p className="mt-0.5 text-xs text-text-muted">
                      Move money between a bank account and a Mobile Money wallet.
                    </p>
                  </div>
                  <span
                    aria-hidden="true"
                    className="shrink-0 text-lg font-medium text-accent"
                  >
                    →
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!filtered && favourites.length > 0 && (
        <section className="mb-5">
          <h2 className="mb-1 text-sm font-semibold text-text-secondary">{t.favourites}</h2>
          <FavouriteOrder items={favourites.map(c => ({ id: c.id, name: c.display_name_en }))} />
          <ul>
            {favourites.map((code) => (
              <ServiceCodeRow key={code.id} code={code} favourited />
            ))}
          </ul>
        </section>
      )}

      {!filtered && recent.length > 0 && (
        <section className="mb-5">
          <h2 className="mb-1 text-sm font-semibold text-text-secondary">{t.recent}</h2>
          <ul>
            {recent.map((code) => (
              <ServiceCodeRow
                key={code.id}
                code={code}
                favourited={favouriteIds.has(code.id)}
              />
            ))}
          </ul>
        </section>
      )}

      {!filtered && frequent.length > 0 ? <section className="mb-5">
        <h2 className="mb-1 text-sm font-semibold text-text-secondary">Frequently used</h2>
        <ul>{frequent.map(code => <ServiceCodeRow key={code.id} code={code} favourited={favouriteIds.has(code.id)} />)}</ul>
      </section> : null}

      <section>
        {!filtered && (favourites.length > 0 || recent.length > 0) && (
          <h2 className="mb-1 text-sm font-semibold text-text-secondary">All services</h2>
        )}
        {codes.length === 0 ? (
          <EmptyState
            title={filtered ? t.noResultsTitle : t.emptyTitle}
            description={filtered ? t.noResultsBody : t.emptyBody}
          />
        ) : (
          <ul>
            {codes.map((code) => (
              <ServiceCodeRow
                key={code.id}
                code={code}
                favourited={favouriteIds.has(code.id)}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
