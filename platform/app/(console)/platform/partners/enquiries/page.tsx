import Link from "next/link";
import { Flash } from "../../../../../components/ui/Flash";
import { SubmitButton } from "../../../../../components/ui/SubmitButton";
import { Card, DataTable, EmptyState, ErrorState, PageHeader, StatusPill, Tabs, Unavailable, buttonCls, ghostButtonCls, inputCls, type Tone } from "../../../../../components/ui/primitives";
import { consoleRpc, requireSession } from "../../../../../lib/console/access";
import { ADVERTISER_KINDS, LINK_DAYS } from "../../../../../lib/console/partner-links";
import { can } from "../../../../../lib/console/permissions";
import { formatDate, formatDateTime, humanizeAction, timeAgo } from "../../../../../lib/format";
import { deleteEnquiry, revokeLink, updateEnquiry } from "./actions";
import { LinkForm } from "./LinkForm";

export const metadata = { title: "Advertiser enquiries & links" };

type Enquiry = { id: string; ref: string; company: string; contact_name: string; email: string; phone: string | null; website: string | null; kind: string; wants_pricing: boolean; message: string | null; source: string; status: string; staff_note: string | null; created_at: string };
type Invite = { id: string; advertiser: string; kind: string; created_at: string; expires_at: string; last_used_at: string | null; emailed_at: string | null; state: "active" | "expired" | "withdrawn"; drafts: number };
const TABS = [{ key: "open", label: "To follow up" }, { key: "invited", label: "Link sent" }, { key: "closed", label: "Closed" }];
const TONE: Record<string, Tone> = { new: "attention", contacted: "info", invited: "positive", closed: "neutral" };
const SOURCE: Record<string, string> = { oneledger: "OneLedger website", cybersafehills: "CyberSafeHills website" };

function EnquiryCard({ e }: { e: Enquiry }) {
  return (
    <li className="p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="break-words font-medium">{e.company} <span className="ml-1 font-mono text-xs font-normal text-text-3">{e.ref}</span></h3>
          <p className="mt-0.5 break-words text-sm text-text-2">{e.contact_name}, <a href={`mailto:${encodeURIComponent(e.email)}`} className="text-accent hover:underline">{e.email}</a>{e.phone ? `, ${e.phone}` : ""}</p>
          <p className="mt-0.5 break-words text-xs text-text-3">{humanizeAction(e.kind)}{e.website ? `, ${e.website}` : ""}. {SOURCE[e.source]}, {formatDateTime(e.created_at)}</p>
        </div>
        <div className="flex flex-wrap gap-2">{e.wants_pricing ? <StatusPill tone="info">Wants the pricing catalogue</StatusPill> : null}<StatusPill tone={TONE[e.status]}>{humanizeAction(e.status)}</StatusPill></div>
      </div>
      {e.message ? <p className="mt-3 whitespace-pre-wrap break-words rounded-control bg-surface-muted px-3 py-2 text-sm text-text-2">{e.message}</p> : null}
      <form action={updateEnquiry} className="mt-3 flex flex-wrap items-center gap-2">
        <input type="hidden" name="id" value={e.id} />
        <select name="status" defaultValue={e.status} aria-label={`Status of ${e.ref}`} className={inputCls}>{["new", "contacted", "invited", "closed"].map((s) => <option key={s} value={s}>{s === "invited" ? "Link sent" : humanizeAction(s)}</option>)}</select>
        <input name="note" defaultValue={e.staff_note ?? ""} maxLength={1000} placeholder="Staff note (not shown to them)" aria-label={`Staff note on ${e.ref}`} className={`${inputCls} min-w-48 flex-1`} />
        <SubmitButton className={ghostButtonCls}>Save</SubmitButton>
        <Link href={`/platform/partners/enquiries?invite=${e.id}#link`} className={buttonCls}>{e.status === "invited" ? "Send a new link" : "Send their link"}</Link>
      </form>
      <details className="mt-2 text-xs text-text-3"><summary className="cursor-pointer">Delete this enquiry</summary>
        <form action={deleteEnquiry} className="mt-2 flex flex-wrap items-center gap-2"><input type="hidden" name="id" value={e.id} /><span>Removes their contact details for good. This cannot be undone.</span><SubmitButton className={ghostButtonCls}>Delete for good</SubmitButton></form></details>
    </li>
  );
}

export default async function EnquiriesPage({ searchParams }: { searchParams: Promise<{ s?: string; invite?: string; ok?: string; err?: string }> }) {
  const session = await requireSession();
  const sp = await searchParams;
  const header = <PageHeader title="Advertiser enquiries & links" subtitle="People who asked to advertise, and the private links advertisers use to submit their own ads."
    actions={<Link href="/platform/partners" className={ghostButtonCls}>Back to offers</Link>} />;
  if (!can(session.access, "manage_partners")) return <>{header}<Unavailable title="Enquiries" reason="These show contact details, so only people who manage partners can open them." /></>;
  const tab = TABS.some((t) => t.key === sp.s) ? sp.s! : "open";
  const [list, invites, all] = await Promise.all([
    consoleRpc<Enquiry[]>(session, "console_partner_enquiry_list", { p_status: tab, p_limit: 100 }),
    consoleRpc<Invite[]>(session, "console_partner_invite_list"),
    sp.invite ? consoleRpc<Enquiry[]>(session, "console_partner_enquiry_list", { p_limit: 200 }) : null,
  ]);
  const from = all?.ok ? all.data.find((e) => e.id === sp.invite) : undefined;
  return (
    <>
      {header}
      <Flash ok={sp.ok} err={sp.err} />
      <Tabs label="Enquiry status" active={tab} items={TABS.map((t) => ({ ...t, href: `/platform/partners/enquiries?s=${t.key}` }))} />
      <Card padded={false} className="mb-4">
        {!list.ok ? <div className="p-4"><ErrorState message="Enquiries could not be loaded." /></div>
          : list.data.length === 0 ? <EmptyState message="No enquiries here." hint="Enquiries from the OneLedger and CyberSafeHills websites arrive here." />
          : <ul className="divide-y divide-border">{list.data.map((e) => <EnquiryCard key={e.id} e={e} />)}</ul>}
      </Card>
      <div id="link" className="scroll-mt-20">
        <Card title={from ? `Send ${from.company} their link` : "Create an advertiser link"} subtitle="The advertiser fills in the ad, adds their images and submits it. It then waits under In review, and nothing appears in the app until you approve it." className="mb-4">
          <LinkForm key={from?.id ?? "blank"} kinds={ADVERTISER_KINDS.map((k) => ({ value: k, label: humanizeAction(k) }))} days={[...LINK_DAYS]}
            from={from ? { id: from.id, company: from.company, kind: from.kind, email: from.email, contact: from.contact_name } : undefined} />
        </Card>
      </div>
      <Card title="Links" subtitle="Withdraw a link to stop it opening. Ads already submitted stay. To send a link again later, create a new one: we don't keep the address of old links." padded={false}>
        {!invites.ok ? <div className="p-4"><ErrorState message="Links could not be loaded." /></div> : invites.data.length === 0 ? <EmptyState message="No links yet." hint="Create one above." /> : (
          <div className="p-1"><DataTable caption="Advertiser links" columns={["Advertiser", "State", "Works until", "Emailed", "Last opened", "Unsent drafts", ""]}>
            {invites.data.map((i) => (
              <tr key={i.id}>
                <td className="px-3 py-2.5">{i.advertiser}<span className="ml-1 text-xs text-text-3">{humanizeAction(i.kind)}</span></td>
                <td className="px-3 py-2.5"><StatusPill tone={i.state === "active" ? "positive" : "neutral"}>{humanizeAction(i.state)}</StatusPill></td>
                <td className="whitespace-nowrap px-3 py-2.5 text-text-2">{formatDate(i.expires_at)}</td>
                <td className="whitespace-nowrap px-3 py-2.5 text-text-2">{i.emailed_at ? timeAgo(i.emailed_at) : "No"}</td>
                <td className="whitespace-nowrap px-3 py-2.5 text-text-2">{i.last_used_at ? timeAgo(i.last_used_at) : "Not yet"}</td>
                <td className="px-3 py-2.5 tabular-nums text-text-2">{i.drafts}</td>
                <td className="px-3 py-2.5 text-right">{i.state === "active" ? <form action={revokeLink}><input type="hidden" name="id" value={i.id} /><SubmitButton className={ghostButtonCls} aria-label={`Withdraw the link for ${i.advertiser}`}>Withdraw</SubmitButton></form> : null}</td>
              </tr>
            ))}
          </DataTable></div>
        )}
      </Card>
    </>
  );
}
