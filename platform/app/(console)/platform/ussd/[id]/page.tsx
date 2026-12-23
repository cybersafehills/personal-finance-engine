import Link from "next/link";
import { notFound } from "next/navigation";
import { consoleRpc, requireSession } from "../../../../../lib/console/access";
import { can } from "../../../../../lib/console/permissions";
import { CATEGORIES, NETWORKS, STATES, fromDetail, purposeLabel, type CodeDetail, type Directory } from "../../../../../lib/console/ussd";
import { formatDate } from "../../../../../lib/format";
import { Flash } from "../../../../../components/ui/Flash";
import { Card, DataTable, ErrorState, PageHeader, StatusPill, buttonCls, ghostButtonCls } from "../../../../../components/ui/primitives";
import { SubmitButton } from "../../../../../components/ui/SubmitButton";
import { codesAction } from "../actions";
import { CodeForm } from "../CodeForm";

export const metadata = { title: "USSD code" };
export const dynamic = "force-dynamic";

const HELD = ["mtn-airtime-other", "mtn-electricity"];

export default async function CodePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const session = await requireSession();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [result, dir] = await Promise.all([consoleRpc<CodeDetail>(session, "console_ussd_code", { p_id: id }), consoleRpc<Directory>(session, "console_ussd_directory")]);
  if (!result.ok || !dir.ok) return <><PageHeader title="USSD code" /><ErrorState message="This code could not be loaded, or you do not have access." /></>;
  const c = result.data, live = c.state === "published", publish = can(session.access, "publish_ussd_codes");
  const held = c.state === "temporarily_unavailable" && HELD.includes(c.slug);
  const editable = c.state !== "archived" && c.state !== "deprecated" && (live ? publish : can(session.access, "manage_ussd_codes"));

  return <>
    <PageHeader title={c.display_name_en} subtitle={`${c.provider_name} · ${CATEGORIES[c.category] ?? c.category}${c.intent ? ` · ${purposeLabel(c.intent)}` : ""}`}
      actions={<><StatusPill tone={STATES[c.state]?.tone}>{STATES[c.state]?.label ?? c.state}</StatusPill><Link href="/platform/ussd" className={ghostButtonCls}>All codes</Link></>} />
    <Flash ok={sp.ok} err={sp.err} />
    {held ? <p className="mb-4 rounded-control bg-info-soft px-3 py-2.5 text-sm text-info-ink">Held until the network confirms it. It is released together with the airtime code, not from this page.</p> : null}
    {c.reports.length ? <Card title={`${c.reports.length} ${c.reports.length === 1 ? "report" : "reports"} from people`} className="mb-4">
      <ul className="flex flex-col gap-2 text-sm">{c.reports.map((r, i) => <li key={i}><span className="font-medium">{r.type.replace(/_/g, " ")}</span> <span className="text-text-3">{formatDate(r.created_at)}</span>{r.details ? <span className="block text-text-2">{r.details}</span> : null}</li>)}</ul>
    </Card> : null}
    {publish && c.state !== "archived" ? <Card title="Status" className="mb-4" subtitle={live ? "Phones show this code now." : "Phones do not show this code."}>
      <form action={codesAction} className="flex flex-wrap items-center gap-3 text-sm">
        <input type="hidden" name="ids" value={c.id} /><input type="hidden" name="from" value={`/platform/ussd/${c.id}`} />
        {live ? <SubmitButton name="action" value="pause" className={ghostButtonCls}>Pause</SubmitButton> : c.state !== "deprecated" && !held ? <>
          <label className="flex items-center gap-2"><input type="checkbox" name="checked" value="yes" />I checked this code</label>
          <SubmitButton name="action" value="publish" className={buttonCls}>Publish as saved</SubmitButton></> : null}
        <SubmitButton name="action" value="remove" className={ghostButtonCls}>Remove for good</SubmitButton>
      </form>
    </Card> : null}
    {editable ? <CodeForm key={c.version} id={c.id} version={c.version} initial={fromDetail(c)} providers={dir.data.providers} live={live} canPublish={publish && !held}
      others={dir.data.codes.filter((o) => o.id !== c.id && o.state !== "archived").map((o) => ({ code: o.code, name: o.name, provider: o.provider_name }))} />
      : <Card title="The code"><p className="font-mono text-lg">{c.ussd_template}</p>
        <p className="mt-1 text-sm text-text-2">{c.supported_networks.length ? c.supported_networks.map((n) => NETWORKS[n] ?? n).join(", ") : "Any network"}</p>
        {c.description_en ? <p className="mt-2 text-sm text-text-2">{c.description_en}</p> : null}</Card>}
    <Card title="History" className="mt-4" padded={false}>
      <DataTable caption="Changes to this code" columns={["Version", "Code", "Status", "Reason", "Date"]}>
        {c.history.map((h) => <tr key={h.version}><td className="px-3 py-2.5 tabular-nums">{h.version}</td><td className="px-3 py-2.5 font-mono text-[13px]">{h.code}</td>
          <td className="px-3 py-2.5">{STATES[h.state]?.label ?? h.state}</td><td className="px-3 py-2.5 text-text-2">{h.reason?.startsWith("state ") ? "" : h.reason}</td><td className="whitespace-nowrap px-3 py-2.5 text-text-2">{formatDate(h.at)}</td></tr>)}
      </DataTable>
    </Card>
  </>;
}
