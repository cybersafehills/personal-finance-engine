import Link from "next/link";
import { notFound } from "next/navigation";
import { consoleRpc, requireSession } from "../../../../../lib/console/access";
import { can } from "../../../../../lib/console/permissions";
import { STATES, feeText, fromService, type Content } from "../../../../../lib/console/app-content";
import { formatDate } from "../../../../../lib/format";
import { Flash } from "../../../../../components/ui/Flash";
import { Card, DataTable, ErrorState, PageHeader, StatusPill, ghostButtonCls } from "../../../../../components/ui/primitives";
import { SubmitButton } from "../../../../../components/ui/SubmitButton";
import { hideService } from "../actions";
import { ServiceForm } from "../ServiceForm";

export const metadata = { title: "Service" };
export const dynamic = "force-dynamic";

export default async function ServicePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const session = await requireSession();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const result = await consoleRpc<Content>(session, "console_app_content", { p_id: id });
  if (!result.ok) return <><PageHeader title="Service" /><ErrorState message="This service could not be loaded, or you do not have access." /></>;
  const s = result.data.services.find((x) => x.id === id);
  if (!s) notFound();
  const live = s.state === "published", publish = can(session.access, "publish_app_content");
  const editable = s.state !== "removed" && (live ? publish : can(session.access, "manage_app_content"));
  return <>
    <PageHeader title={s.name_en} subtitle={`${s.provider} · ${s.checked_on ? `Checked ${formatDate(s.checked_on)}` : "Not checked yet"}`}
      actions={<><StatusPill tone={STATES[s.state].tone}>{STATES[s.state].label}</StatusPill><Link href="/platform/app-content" className={ghostButtonCls}>All services</Link></>} />
    <Flash ok={sp.ok} err={sp.err} />
    {editable ? <ServiceForm key={s.version} id={s.id} version={s.version} initial={fromService(s)} groups={result.data.settings.content.groups} live={live} canPublish={publish} />
      : <Card title="The service"><p className="font-medium">{feeText(s.fee)}</p><p className="mt-1 text-sm text-text-2">{s.hint_en}</p><p className="mt-1 text-sm text-text-2">{s.hint_fr}</p>
        <p className="mt-2 break-all text-sm text-text-3">{s.url}</p>{s.menu_code ? <p className="mt-1 font-mono text-sm">{s.menu_code}</p> : null}</Card>}
    {publish && s.state !== "removed" ? <Card title="Take it off phones" className="mt-4" subtitle="Pausing can be undone by publishing again. Removing cannot.">
      <form action={hideService} className="flex flex-wrap gap-3"><input type="hidden" name="id" value={s.id} />
        {live ? <SubmitButton name="action" value="pause" className={ghostButtonCls}>Pause</SubmitButton> : null}
        <SubmitButton name="action" value="remove" className={ghostButtonCls}>Remove for good</SubmitButton></form>
    </Card> : null}
    <Card title="History" className="mt-4" padded={false}>
      <DataTable caption="Changes to this service" columns={["Version", "Fee", "Code", "Status", "Reason", "Date"]}>
        {result.data.history.map((h) => <tr key={h.version}><td className="px-3 py-2.5 tabular-nums">{h.version}</td><td className="px-3 py-2.5 tabular-nums">{feeText(h.fee)}</td><td className="px-3 py-2.5 font-mono text-[13px]">{h.code}</td>
          <td className="px-3 py-2.5">{h.state ? STATES[h.state].label : ""}</td><td className="px-3 py-2.5 text-text-2">{h.reason}</td><td className="whitespace-nowrap px-3 py-2.5 text-text-2">{formatDate(h.at)}</td></tr>)}
      </DataTable>
    </Card>
  </>;
}
