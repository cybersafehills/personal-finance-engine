import Link from "next/link";
import { consoleRpc, requireSession } from "../../../../lib/console/access";
import { can } from "../../../../lib/console/permissions";
import { STATES, feeText, filterServices, type Content } from "../../../../lib/console/app-content";
import { formatDate } from "../../../../lib/format";
import { Flash } from "../../../../components/ui/Flash";
import { Card, DataTable, EmptyState, ErrorState, PageHeader, StatusPill, Toolbar, buttonCls, ghostButtonCls, inputCls } from "../../../../components/ui/primitives";
import { SubmitButton } from "../../../../components/ui/SubmitButton";

export const metadata = { title: "App content" };
export const dynamic = "force-dynamic";

const PATH = "/platform/app-content";

export default async function AppContentPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; q?: string; state?: string; group?: string }> }) {
  const session = await requireSession();
  const [result, sp] = await Promise.all([consoleRpc<Content>(session, "console_app_content"), searchParams]);
  if (!result.ok) return <><PageHeader title="App content" /><ErrorState message="App content could not be loaded, or you do not have access." /></>;
  const { services, settings } = result.data, groups = settings.content.groups;
  const found = filterServices(services, sp);
  return <>
    <PageHeader title="App content" subtitle="Government services in the phone app. What you publish here reaches phones without an app update."
      actions={<><Link href={`${PATH}/settings`} className={ghostButtonCls}>Codes, amounts and categories</Link>
        {can(session.access, "manage_app_content") ? <Link href={`${PATH}/new`} className={buttonCls}>Add a service</Link> : null}</>} />
    <Flash ok={sp.ok} err={sp.err} />
    <Toolbar>
      <form className="flex flex-wrap items-center gap-2">
        <input name="q" type="search" defaultValue={sp.q} placeholder="Name, provider or code" aria-label="Search services" className={`${inputCls} w-56`} />
        <select name="group" defaultValue={sp.group ?? ""} aria-label="Category" className={inputCls}><option value="">All categories</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.en}</option>)}</select>
        <select name="state" defaultValue={sp.state ?? ""} aria-label="Status" className={inputCls}><option value="">All but removed</option>{Object.entries(STATES).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}</select>
        <SubmitButton native className={ghostButtonCls}>Filter</SubmitButton>
        {sp.q || sp.state || sp.group ? <Link href={PATH} className="text-sm text-accent hover:underline">Clear</Link> : null}
      </form>
    </Toolbar>
    {found.length === 0 ? <Card><EmptyState message="No services match." hint="Try another word or clear the filters." /></Card> : null}
    {groups.map((g) => ({ g, list: found.filter((s) => s.group_id === g.id) })).filter((x) => x.list.length).map(({ g, list }) => <Card key={g.id} title={g.en} className="mb-4" padded={false}>
      <DataTable caption={g.en} columns={["Service", "Fee", "Code", "Checked", "Status"]}>
        {list.map((s) => <tr key={s.id}>
          <td className="px-3 py-2.5"><Link href={`${PATH}/${s.id}`} className="font-medium text-accent hover:underline">{s.name_en}</Link><span className="block text-xs text-text-3">{s.provider}</span></td>
          <td className="whitespace-nowrap px-3 py-2.5 tabular-nums">{feeText(s.fee)}</td>
          <td className="px-3 py-2.5 font-mono text-[13px]">{s.menu_code ?? ""}</td>
          <td className="whitespace-nowrap px-3 py-2.5 text-text-2">{s.checked_on ? formatDate(s.checked_on) : "Not checked"}</td>
          <td className="px-3 py-2.5"><StatusPill tone={STATES[s.state].tone}>{STATES[s.state].label}</StatusPill></td>
        </tr>)}
      </DataTable>
    </Card>)}
  </>;
}
