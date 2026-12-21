/* eslint-disable @next/next/no-img-element -- brand banners come from a public storage bucket at their own sizes */
import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "../../../../../components/ui/Icon";
import { Flash } from "../../../../../components/ui/Flash";
import { Card, DataTable, ErrorState, KpiCard, PageHeader, StatusPill, buttonCls, ghostButtonCls, inputCls, type Tone } from "../../../../../components/ui/primitives";
import { can } from "../../../../../lib/console/permissions";
import { consoleRpc, requireSession } from "../../../../../lib/console/access";
import { formatDate, formatDateTime, humanizeAction } from "../../../../../lib/format";
import { CREATIVE_SLOTS, CREATIVE_SLOT_ORDER, LOGO_SPEC, creativeUrl, type CreativeSlot } from "../../../../../lib/console/creatives";
import { clearCreative, decideOffer, saveBrand, uploadCreative } from "../actions";
import { SubmitButton } from "../../../../../components/ui/SubmitButton";
import { PERIODS, fillDays, partnerSummary, periodFrom, rate, surfaceName, type OfferStats } from "../../../../../lib/console/partner-counts";

export const metadata = { title: "Partner offer" };

type Ev = { id: string; kind: string; actor_role: string | null; actor_email: string | null; note: string | null; from_status: string | null; to_status: string | null; created_at: string };
type Asset = { path: string; width: number; height: number; bytes: number };
type Brand = { advertiser_id: string; website_url: string | null; app_url: string | null; brand_colour: string | null; brand_colour_alt: string | null; brand_text: "light" | "dark"; logo_path: string | null; assets: Partial<Record<CreativeSlot, Asset>> };
type Offer = Brand & { id: string; ref: string; advertiser: string; advertiser_kind: string; category: string; title: string; benefit: string; eligibility: string; terms: string; destination_url: string; country: string; language: string; ends_on: string; home_featured: boolean; financial_disclosure: string | null; status: string; review_note: string | null; expired: boolean; submitted_via?: string; events: Ev[] };
const TONE: Record<string, Tone> = { in_review: "attention", changes_requested: "info", approved: "positive", paused: "neutral", ended: "neutral", rejected: "danger" };
const ACTIONS: Record<string, { decision: string; label: string; needsNote: boolean }[]> = {
  in_review: [{ decision: "approve", label: "Approve", needsNote: true }, { decision: "request_changes", label: "Request changes", needsNote: true }, { decision: "reject", label: "Reject", needsNote: true }],
  changes_requested: [{ decision: "reject", label: "Reject", needsNote: true }],
  approved: [{ decision: "pause", label: "Pause", needsNote: false }, { decision: "end", label: "End", needsNote: false }],
  paused: [{ decision: "resume", label: "Resume", needsNote: false }, { decision: "end", label: "End", needsNote: false }],
};
const Field = ({ label, children }: { label: string; children: React.ReactNode }) => <div><dt className="text-xs text-text-3">{label}</dt><dd className="mt-0.5 text-sm text-text">{children}</dd></div>;


const swatch = (hex: string | null) => (hex ? <span aria-hidden className="inline-block h-4 w-4 rounded border border-line align-middle" style={{ background: hex }} /> : null);

/** What the app draws when the brand has not supplied a banner for a size: the brand's colours, logo and headline. */
function Fallback({ o, slot }: { o: Offer; slot: CreativeSlot }) {
  const bg = o.brand_colour ? `linear-gradient(135deg, ${o.brand_colour}, ${o.brand_colour_alt ?? o.brand_colour})` : "linear-gradient(135deg,#475569,#1e293b)";
  const fg = o.brand_text === "dark" ? "#111827" : "#ffffff";
  const logo = creativeUrl(o.logo_path);
  const bar = slot === "bar";
  return (
    <div className={`flex h-full w-full ${bar ? "flex-row items-center gap-3 px-3" : "flex-col justify-between p-4"}`} style={{ background: bg, color: fg }}>
      <div className="flex items-center gap-2">
                {logo ? <img src={logo} alt="" className={bar ? "h-6 w-6 rounded object-contain" : "h-8 w-8 rounded object-contain"} /> : null}
        <span className="text-[10px] font-medium uppercase tracking-wide opacity-80">Sponsored · {o.advertiser}</span>
      </div>
      <p className={`${bar ? "truncate text-sm" : "text-lg"} font-semibold leading-tight`}>{o.title}</p>
      {bar ? null : <span className="self-start rounded-full px-3 py-1 text-xs font-semibold" style={{ background: fg, color: o.brand_colour ?? "#1e293b" }}>View offer</span>}
    </div>
  );
}

function SlotCard({ o, slot, locked }: { o: Offer; slot: CreativeSlot; locked: boolean }) {
  const spec = CREATIVE_SLOTS[slot];
  const asset = o.assets?.[slot];
  const url = creativeUrl(asset?.path);
  return (
    <div className="rounded-control border border-line p-3">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-medium">{spec.label} <span className="font-normal text-text-3">· {spec.width} × {spec.height}</span></h3>
        <StatusPill tone={asset ? "positive" : "neutral"}>{asset ? "Brand banner" : "Built from brand colours"}</StatusPill>
      </div>
      <div className="mb-2 overflow-hidden rounded-card border border-line bg-surface-muted" style={{ aspectRatio: `${spec.width} / ${spec.height}`, maxWidth: slot === "square" ? "14rem" : slot === "tall" ? "12rem" : "26rem" }}>
        {url ? <img src={url} alt={`${spec.label} for ${o.advertiser}`} className="h-full w-full object-cover" /> : slot === "hero" ? <div className="flex h-full items-center justify-center text-xs text-text-3">No offer image: the pop-up uses the brand colour header.</div> : <Fallback o={o} slot={slot} />}
      </div>
      <p className="mb-2 text-xs text-text-3">{spec.where}. {spec.note}{asset ? ` Uploaded ${asset.width} × ${asset.height}, ${Math.round(asset.bytes / 1024)} KB.` : ""}</p>
      {locked ? null : (
        <form action={uploadCreative} className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="offer_id" value={o.id} /><input type="hidden" name="slot" value={slot} /><input type="hidden" name="old_path" value={asset?.path ?? ""} />
          <input type="file" name="file" accept="image/png,image/jpeg,image/webp" required aria-label={`${spec.label} image`} className="max-w-full text-xs" />
          <SubmitButton className={buttonCls}>{asset ? "Replace" : "Upload"}</SubmitButton>
        </form>
      )}
      {asset && !locked ? (
        <form action={clearCreative} className="mt-2"><input type="hidden" name="offer_id" value={o.id} /><input type="hidden" name="slot" value={slot} /><input type="hidden" name="old_path" value={asset.path} /><SubmitButton className={ghostButtonCls}>Remove</SubmitButton></form>
      ) : null}
    </div>
  );
}

/** Anonymous totals the apps reported for this offer. Nothing here is about a person. */
function Results({ o, stats, days }: { o: Offer; stats: OfferStats | null; days: number }) {
  const subtitle = "Anonymous totals reported by the apps: how often the offer was shown, opened and tapped through to the brand. No person, device or session is behind these numbers.";
  if (!stats) return <Card title="Results" subtitle={subtitle}><ErrorState message="Results could not be loaded." /></Card>;
  const t = stats.totals;
  const series = fillDays(stats.from, stats.days, stats.by_day);
  const peak = Math.max(1, ...series.map((d) => d.views));
  return (
    <Card title="Results" subtitle={subtitle}
      action={<nav aria-label="Results period" className="flex gap-1">{PERIODS.map((p) => <Link key={p} href={`/platform/partners/${o.id}?days=${p}`} aria-current={p === days ? "page" : undefined} className={`rounded-control px-2 py-1 text-xs ${p === days ? "bg-surface-muted font-semibold text-text" : "text-text-3 hover:text-text"}`}>{p} days</Link>)}</nav>}>
      {stats.measurement_enabled ? null : <p className="mb-3 rounded-control border border-line bg-surface-muted p-2 text-xs text-text-2">Counting is OFF, so nothing new is being recorded. A Platform Owner can turn it on in <Link href="/platform/partners/placements" className="text-accent hover:underline">Placement settings</Link>.</p>}
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <KpiCard label="Shown" value={t.views} spark={series.map((d) => d.views)} help="Once per offer and place per day while the app stays open on a phone; reopening the app can count again" />
        <KpiCard label="Opened" value={t.opens} hint={`${rate(t.opens, t.views)} of shown`} />
        <KpiCard label="Tapped through" value={t.visits} hint={`${rate(t.visits, t.views)} of shown`} help="Taps on the brand's link, website or app button" />
      </div>
      {stats.by_placement.length === 0 ? <p className="text-sm text-text-3">Nothing reported in the last {stats.days} days.</p> : (
        <DataTable caption="Results by place" columns={["Place", "Shown", "Opened", "Tapped through", "Tap-through rate"]}>
          {stats.by_placement.map((p) => (
            <tr key={p.placement}>
              <td className="px-3 py-2 text-text">{surfaceName(p.placement)}</td>
              <td className="px-3 py-2 tabular-nums">{p.views}</td><td className="px-3 py-2 tabular-nums">{p.opens}</td>
              <td className="px-3 py-2 tabular-nums">{p.visits}</td><td className="px-3 py-2 tabular-nums">{rate(p.visits, p.views)}</td>
            </tr>
          ))}
        </DataTable>
      )}
      {t.views > 0 ? (
        <figure className="mt-4">
          <figcaption className="mb-1 text-xs text-text-3">Shown per day, {formatDate(stats.from)} to today</figcaption>
          <div className="flex h-16 items-end gap-px" role="img" aria-label={`Shown per day over ${stats.days} days, peak ${peak}`}>
            {series.map((d) => <div key={d.day} title={`${d.day}: shown ${d.views}, opened ${d.opens}, tapped through ${d.visits}`} className="flex-1 rounded-t-sm bg-accent/70" style={{ height: `${Math.max(d.views ? 4 : 1, (d.views / peak) * 100)}%`, opacity: d.views ? 1 : 0.25 }} />)}
          </div>
        </figure>
      ) : null}
      <p className="mt-3 text-xs text-text-3">Since counting began{stats.all_time.first_day ? ` (${formatDate(stats.all_time.first_day)})` : ""}: shown {stats.all_time.views}, opened {stats.all_time.opens}, tapped through {stats.all_time.visits}. Figures are reported by the apps and cannot be checked against any one person; treat them as indicative, not audited.</p>
      {t.views > 0 ? (
        <details className="mt-3">
          <summary className="cursor-pointer text-sm text-accent">Summary to send the partner</summary>
          <textarea readOnly rows={6} aria-label="Summary to send the partner" className={`${inputCls} mt-2 h-auto w-full py-2 font-mono text-xs`} defaultValue={partnerSummary(o, stats)} />
        </details>
      ) : null}
    </Card>
  );
}

export default async function OfferPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string; days?: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const sp = await searchParams;
  const session = await requireSession();
  const days = periodFrom(sp.days);
  const [r, st] = await Promise.all([
    consoleRpc<Offer>(session, "console_partner_offer_get", { p_id: id }),
    consoleRpc<OfferStats>(session, "console_partner_offer_stats", { p_id: id, p_days: days }),
  ]);
  if (!r.ok) return (<><PageHeader title="Partner offer" /><ErrorState message="This offer could not be loaded." /></>);
  const o = r.data;
  const financial = o.category === "Banking";
  const canManage = can(session.access, "manage_partners");
  const canApproveFinancial = can(session.access, "approve_financial_partners");
  const actions = (ACTIONS[o.status] ?? []).filter((a) => !(financial && ["approve", "resume"].includes(a.decision) && !canApproveFinancial));
  return (
    <>
      <Link href="/platform/partners" className="mb-3 inline-flex items-center gap-1 text-sm text-text-3 hover:text-text"><Icon name="prev" size={14} /> All offers</Link>
      <PageHeader title={o.title} subtitle={`${o.ref} · ${o.advertiser} (${humanizeAction(o.advertiser_kind)}) · ends ${formatDate(o.ends_on)}${o.expired ? " · expired" : ""}`} actions={<StatusPill tone={TONE[o.status]}>{humanizeAction(o.status)}</StatusPill>} />
      <Flash ok={sp.ok} err={sp.err} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="space-y-4">
          <Card title="What users would see" subtitle="Labelled Sponsored in the app. Review the claim, eligibility, terms and destination before approving.">
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Headline">{o.title}</Field><Field label="Category">{o.category}</Field>
              <Field label="Benefit">{o.benefit}</Field><Field label="Eligibility">{o.eligibility}</Field>
              <Field label="Country · language">{o.country} · {o.language}</Field><Field label="Home placement">{o.home_featured ? "Eligible" : "Not eligible"}</Field>
              <div className="sm:col-span-2"><Field label="Terms"><span className="whitespace-pre-wrap">{o.terms}</span></Field></div>
              <div className="sm:col-span-2"><Field label="Destination (shown before leaving OneLedger)"><span className="break-all font-mono text-xs">{o.destination_url}</span></Field></div>
              {financial ? <div className="sm:col-span-2"><Field label="Financial promotion disclosure"><span className="whitespace-pre-wrap">{o.financial_disclosure}</span></Field></div> : null}
            </dl>
          </Card>
          <Results o={o} stats={st.ok ? st.data : null} days={days} />
          <Card title="Brand look and feel" subtitle="So the ad arrives as the company it stands for: its colours, logo and links. Used for any size the brand has not designed a banner for, and for the offer pop-up and page.">
            {canManage ? (
              <form action={saveBrand} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <input type="hidden" name="offer_id" value={o.id} /><input type="hidden" name="advertiser_id" value={o.advertiser_id} />
                <label className="text-xs text-text-3">Brand colour {swatch(o.brand_colour)}<input name="brand_colour" defaultValue={o.brand_colour ?? ""} placeholder="#123456" pattern="#[0-9A-Fa-f]{6}" maxLength={7} className={`${inputCls} mt-1 w-full font-mono`} /></label>
                <label className="text-xs text-text-3">Second colour (optional, for the gradient) {swatch(o.brand_colour_alt)}<input name="brand_colour_alt" defaultValue={o.brand_colour_alt ?? ""} placeholder="#654321" pattern="#[0-9A-Fa-f]{6}" maxLength={7} className={`${inputCls} mt-1 w-full font-mono`} /></label>
                <label className="text-xs text-text-3">Text on the brand colour
                  <select name="brand_text" defaultValue={o.brand_text} className={`${inputCls} mt-1 w-full`}><option value="light">White text (for dark colours)</option><option value="dark">Dark text (for light colours)</option></select></label>
                <label className="text-xs text-text-3">Website<input name="website" type="url" defaultValue={o.website_url ?? ""} placeholder="https://brand.example" maxLength={500} className={`${inputCls} mt-1 w-full`} /></label>
                <label className="text-xs text-text-3 sm:col-span-2">App link (Play Store, App Store or web app) (optional)<input name="app_url" type="url" defaultValue={o.app_url ?? ""} placeholder="https://play.google.com/store/apps/details?id=…" maxLength={500} className={`${inputCls} mt-1 w-full`} /></label>
                <div className="sm:col-span-2 flex flex-wrap items-center gap-3">
                  {creativeUrl(o.logo_path) ? <img src={creativeUrl(o.logo_path)!} alt={`${o.advertiser} logo`} className="h-12 w-12 rounded border border-line object-contain" /> : <span className="flex h-12 w-12 items-center justify-center rounded border border-dashed border-line text-[10px] text-text-3">No logo</span>}
                  <label className="text-xs text-text-3">{LOGO_SPEC.label}: {LOGO_SPEC.note}<input type="file" name="logo" accept="image/png,image/jpeg,image/webp" className="mt-1 block text-xs" /></label>
                  {o.logo_path ? <label className="flex items-center gap-1 text-xs text-text-3"><input type="checkbox" name="clear_logo" /> Remove logo</label> : null}
                </div>
                <div className="sm:col-span-2"><SubmitButton className={buttonCls}>Save brand</SubmitButton> <span className="ml-2 text-xs text-text-3">Applies to every offer from {o.advertiser}. Changes are audited.</span></div>
              </form>
            ) : <p className="text-sm text-text-2">You can view the brand look and feel but not change it.</p>}
          </Card>
          <Card title="Brand banners" subtitle="Ask the brand to design each size below, then upload them here. The preview shows exactly what users see; sizes the brand skips are built from the brand colours.">
            {o.status === "approved" ? <p className="mb-3 rounded-control bg-surface-muted px-3 py-2 text-sm text-text-2">This offer is live. Pause it to change a banner, then resume it so the new image is reviewed.</p> : null}
            <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
              {CREATIVE_SLOT_ORDER.map((slot) => <SlotCard key={slot} o={o} slot={slot} locked={!canManage || o.status === "approved"} />)}
            </div>
          </Card>
          <Card title="Review history" subtitle="Append-only. Entries cannot be edited or removed.">
            <ol className="space-y-4">
              {o.events.map((e) => (
                <li key={e.id} className="flex gap-3">
                  <span aria-hidden className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-accent" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm"><span className="font-medium">{humanizeAction(e.kind)}{e.from_status ? `: ${humanizeAction(e.from_status)} → ${humanizeAction(e.to_status ?? "")}` : ""}</span>
                      <span className="ml-2 text-xs text-text-3">{e.actor_email ?? e.actor_role} · {formatDateTime(e.created_at)}</span></p>
                    {e.note ? <p className="mt-1 whitespace-pre-wrap rounded-control bg-surface-muted px-3 py-2 text-sm text-text-2">{e.note}</p> : null}
                  </div>
                </li>
              ))}
            </ol>
          </Card>
        </div>
        <div className="space-y-4">
          {canManage && actions.length ? (
            <Card title="Decision" subtitle={financial ? "Financial provider: identity, authorization evidence, claims and disclosure need a Platform Owner. Approval does not mean OneLedger guarantees the product." : "A short note is required to approve, request changes or reject."}>
              {o.submitted_via === "partner" ? <p className="mb-2 rounded-control bg-surface-muted px-3 py-2 text-sm text-text-2">{o.advertiser} sent this themselves. If you request changes or reject it, they will read your note.</p> : null}
              <form action={decideOffer} className="space-y-2">
                <input type="hidden" name="id" value={o.id} />
                <textarea name="note" maxLength={500} rows={3} placeholder="Review note (10+ characters to approve, request changes or reject)" className={`${inputCls} h-auto w-full py-2`} aria-label="Review note" />
                <div className="flex flex-wrap gap-2">
                  {actions.map((a, i) => <SubmitButton key={a.decision} name="decision" value={a.decision} className={i === 0 ? buttonCls : ghostButtonCls}>{a.label}</SubmitButton>)}
                </div>
              </form>
            </Card>
          ) : financial && o.status === "in_review" ? <Card title="Decision"><p className="text-sm text-text-2">Banking offers can be approved only by a Platform Owner.</p></Card> : null}
          <Link href="/platform/partners/placements" className={`${ghostButtonCls} w-full`}>Placement settings</Link>
        </div>
      </div>
    </>
  );
}
