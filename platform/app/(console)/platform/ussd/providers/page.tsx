import Link from "next/link";
import { consoleRpc, requireSession } from "../../../../../lib/console/access";
import { can } from "../../../../../lib/console/permissions";
import { NETWORKS, PROVIDER_KINDS, type ConsoleProvider, type Directory } from "../../../../../lib/console/ussd";
import { Flash } from "../../../../../components/ui/Flash";
import { Card, ErrorState, PageHeader, StatusPill, buttonCls, ghostButtonCls, inputCls } from "../../../../../components/ui/primitives";
import { SubmitButton } from "../../../../../components/ui/SubmitButton";
import { saveProvider } from "../actions";

export const metadata = { title: "USSD providers" };
export const dynamic = "force-dynamic";

function ProviderFields({ p }: { p?: ConsoleProvider }) {
  return <>
    {p ? <input type="hidden" name="id" value={p.id} /> : null}
    <label className="text-sm"><span className="mb-1 block text-text-2">Name</span><input name="name" required minLength={2} maxLength={80} defaultValue={p?.name} className={`${inputCls} w-56`} /></label>
    <label className="text-sm"><span className="mb-1 block text-text-2">Type</span><select name="kind" defaultValue={p?.kind ?? "bank"} className={inputCls}>{Object.entries(PROVIDER_KINDS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}</select></label>
    <fieldset className="text-sm"><legend className="mb-1 text-text-2">Codes usually work on</legend><div className="flex h-9 items-center gap-4">
      {Object.entries(NETWORKS).map(([k, label]) => <label key={k} className="flex items-center gap-2"><input type="checkbox" name="networks" value={k} defaultChecked={p ? p.networks.includes(k) : true} />{label}</label>)}</div></fieldset>
  </>;
}

export default async function ProvidersPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const session = await requireSession();
  const [result, sp] = await Promise.all([consoleRpc<Directory>(session, "console_ussd_directory"), searchParams]);
  const manage = can(session.access, "manage_ussd_codes"), publish = can(session.access, "publish_ussd_codes");
  return <>
    <PageHeader title="USSD providers" subtitle="Banks, networks and companies whose codes are in the directory." actions={<Link href="/platform/ussd" className={ghostButtonCls}>All codes</Link>} />
    <Flash ok={sp.ok} err={sp.err} />
    {!result.ok ? <ErrorState message="Providers could not be loaded, or you do not have access." /> : <>
      {manage ? <Card title="Add a provider" className="mb-4"><form action={saveProvider} className="flex flex-wrap items-end gap-3"><ProviderFields /><SubmitButton className={buttonCls}>Add provider</SubmitButton></form>
        <p className="mt-3 text-xs text-text-3">A new provider shows its initials in the app until its logo is added in an app update.</p></Card> : null}
      <Card title={`${result.data.providers.length} providers`} padded={false}><ul className="divide-y divide-border">
        {result.data.providers.map((p) => <li key={p.id} className="px-4 py-3 text-sm">
          <div className="flex flex-wrap items-center gap-3">
            <Link href={`/platform/ussd?provider=${p.slug}`} className="font-medium text-accent hover:underline">{p.name}</Link>
            <span className="text-text-3">{PROVIDER_KINDS[p.kind] ?? p.kind} · {p.live} live of {p.total}</span>
            {p.status === "active" ? null : <StatusPill tone="attention">Hidden</StatusPill>}
            {manage ? <Link href={`/platform/ussd/new?provider=${p.slug}`} className="ml-auto text-accent hover:underline">Add a code</Link> : null}
          </div>
          {publish ? <details className="mt-1"><summary className="cursor-pointer text-xs text-text-3">Change</summary>
            <form action={saveProvider} className="mt-2 flex flex-wrap items-end gap-3"><ProviderFields p={p} />
              <label className="flex h-9 items-center gap-2"><input type="checkbox" name="active" value="yes" defaultChecked={p.status === "active"} />Show this provider and its codes</label>
              <SubmitButton className={ghostButtonCls}>Save</SubmitButton></form></details> : null}
        </li>)}
      </ul></Card>
    </>}
  </>;
}
