import type { Metadata } from "next";
import Link from "next/link";

import { AdStatus, AdvertiserFrame, PortalProblem } from "../../../components/partners/AdvertiserFrame";
import { loadPortal } from "../../../lib/partners/portal";

// An advertiser's private page (/advertiser/<token>): their ads and where each
// one stands. Staff issue the link in the platform console; the token is the
// only access control, so the page is never indexed or cached.
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Advertise on OneLedger", robots: { index: false, follow: false } };

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { dateStyle: "long", timeZone: "Africa/Kigali" });

export default async function AdvertiserPage({ params }: PageProps<"/advertiser/[token]">) {
  const { token } = await params;
  const result = await loadPortal(token);
  if (result.kind !== "ok") return <PortalProblem kind={result.kind} />;
  const { portal } = result;
  return (
    <AdvertiserFrame>
      <div>
        <h1 className="text-3xl font-semibold tracking-tight text-text-primary">Ads by {portal.advertiser}</h1>
        <p className="mt-2 max-w-prose text-text-secondary">Write your ad, add your images and submit it. We review every ad before it can appear in OneLedger.</p>
      </div>
      <Link href={`/advertiser/${token}/new`} className="inline-flex min-h-11 items-center self-start rounded-control bg-accent px-5 text-sm font-medium text-accent-foreground">Create an ad</Link>
      {portal.offers.length ? (
        <ul className="divide-y divide-border-subtle rounded-card border border-border-subtle bg-surface">
          {portal.offers.map((offer) => (
            <li key={offer.id}>
              <Link href={`/advertiser/${token}/${offer.id}`} className="flex items-center justify-between gap-4 p-4 hover:bg-background">
                <span className="min-w-0"><span className="block truncate font-medium text-text-primary">{offer.title}</span>
                  <span className="text-sm text-text-muted">{offer.ref}, until {day(offer.ends_on)}</span></span>
                <AdStatus offer={offer} />
              </Link>
            </li>
          ))}
        </ul>
      ) : <p className="rounded-card border border-dashed border-border-strong p-6 text-sm text-text-secondary">You haven&apos;t created an ad yet. It takes your headline, the terms, and your logo or banners.</p>}
      <p className="text-sm text-text-muted">This link works until {day(portal.expires_at)}.</p>
    </AdvertiserFrame>
  );
}
