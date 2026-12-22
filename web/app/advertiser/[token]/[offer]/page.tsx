import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { CREATIVE_SLOT_ORDER } from "../../../../../platform/lib/console/creatives";
import { AdDetailsForm, BannerSlot, BrandLookForm, SubmitAd } from "../../../../components/partners/AdPieces";
import { AdStatus, AdvertiserFrame, PortalProblem, statusCopy } from "../../../../components/partners/AdvertiserFrame";
import { EDITABLE, loadPortal, type PortalOffer } from "../../../../lib/partners/portal";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your ad on OneLedger", robots: { index: false, follow: false } };

function Section({ title, lead, children }: { title: string; lead: string; children: React.ReactNode }) {
  return (
    <section className="rounded-card border border-border-subtle bg-surface p-5 sm:p-6">
      <h2 className="text-lg font-semibold text-text-primary">{title}</h2>
      <p className="mb-5 mt-1 text-sm text-text-secondary">{lead}</p>
      {children}
    </section>
  );
}

function Written({ offer }: { offer: PortalOffer }) {
  const rows: [string, string][] = [
    ["Headline", offer.title], ["Benefit", offer.benefit], ["Category", offer.category], ["Who can take it up", offer.eligibility],
    ["Where a tap leads", offer.destination_url], ["Last day", offer.ends_on], ["Terms", offer.terms],
    ...(offer.financial_disclosure ? [["Financial disclosure", offer.financial_disclosure] as [string, string]] : []),
  ];
  return <dl className="grid gap-4">{rows.map(([name, value]) => <div key={name}><dt className="text-xs text-text-muted">{name}</dt><dd className="mt-0.5 whitespace-pre-wrap break-words text-sm text-text-primary">{value}</dd></div>)}</dl>;
}

export default async function AdPage({ params }: PageProps<"/advertiser/[token]/[offer]">) {
  const { token, offer: id } = await params;
  const result = await loadPortal(token);
  if (result.kind !== "ok") return <PortalProblem kind={result.kind} />;
  const { portal } = result;
  const offer = id === "new" ? null : portal.offers.find((o) => o.id === id);
  if (offer === undefined) notFound();
  const financial = portal.kind === "financial_provider";
  const editable = !offer || EDITABLE.has(offer.status);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Kigali" });
  return (
    <AdvertiserFrame>
      <div>
        <Link href={`/advertiser/${token}`} className="text-sm text-text-secondary underline underline-offset-4">All ads by {portal.advertiser}</Link>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <h1 className="min-w-0 break-words text-3xl font-semibold tracking-tight text-text-primary">{offer ? offer.title : "Create an ad"}</h1>
          {offer ? <AdStatus offer={offer} /> : null}
        </div>
        {offer ? <p className="mt-2 text-text-secondary">{statusCopy(offer)[1]} Reference {offer.ref}.</p> : <p className="mt-2 text-text-secondary">Start with the words. You add your logo and banners next, and nothing is sent until you submit.</p>}
      </div>
      {offer?.review_note ? (
        <div className="rounded-card border border-attention/30 bg-attention-bg p-4 text-sm text-attention">
          <p className="font-medium">{offer.status === "rejected" ? "Why it wasn't accepted" : "What to change"}</p>
          <p className="mt-1 whitespace-pre-wrap">{offer.review_note}</p>
        </div>
      ) : null}
      <Section title="What your ad says" lead="Shown in OneLedger with a clear Sponsored label.">
        {editable ? <AdDetailsForm key={offer?.id ?? "new"} token={token} offer={offer} financial={financial} today={today} /> : <Written offer={offer!} />}
      </Section>
      {offer ? (
        <>
          {editable ? <Section title="Your brand look" lead="Used for every ad you run, and for any size you don't have a banner for."><BrandLookForm token={token} portal={portal} /></Section> : null}
          <Section title="Your banners" lead={editable ? "All optional. PNG, JPEG or WebP, up to 2 MB each. For sizes you skip, the preview shows what we build from your colours." : "The images submitted with this ad."}>
            <ul className="grid gap-4 sm:grid-cols-2">{CREATIVE_SLOT_ORDER.map((slot) => <BannerSlot key={slot} token={token} portal={portal} offer={offer} slot={slot} editable={editable} />)}</ul>
          </Section>
          {editable ? <Section title="Submit for review" lead="This saves any changes above and sends the ad to us. It is locked while we check it."><SubmitAd token={token} offerId={offer.id} again={offer.status === "changes_requested"} /></Section> : null}
        </>
      ) : null}
    </AdvertiserFrame>
  );
}
