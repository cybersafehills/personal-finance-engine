import Link from "next/link";
import { consoleRpc, requireSession } from "../../../../lib/console/access";
import { can } from "../../../../lib/console/permissions";
import { STATES, filterCodes, type Directory } from "../../../../lib/console/ussd";
import { Flash } from "../../../../components/ui/Flash";
import { Card, EmptyState, ErrorState, KpiCard, PageHeader, Pager, Toolbar, buttonCls, ghostButtonCls, inputCls } from "../../../../components/ui/primitives";
import { SubmitButton } from "../../../../components/ui/SubmitButton";
import { CodeTable } from "./CodeTable";

export const metadata = { title: "USSD codes" };
export const dynamic = "force-dynamic";

const PATH = "/platform/ussd";
const SIZE = 100;
type Params = { ok?: string; err?: string; q?: string; state?: string; provider?: string; page?: string };

export default async function UssdPage({ searchParams }: { searchParams: Promise<Params> }) {
  const session = await requireSession();
  const [result, sp] = await Promise.all([consoleRpc<Directory>(session, "console_ussd_directory"), searchParams]);
  const manage = can(session.access, "manage_ussd_codes");
  const { providers, codes } = result.ok ? result.data : { providers: [], codes: [] };
  const found = filterCodes(codes, sp);
  const page = Math.min(Math.max(1, Math.trunc(Number(sp.page)) || 1), Math.max(1, Math.ceil(found.length / SIZE)));
  const shown = found.slice((page - 1) * SIZE, page * SIZE);
  const href = (patch: Partial<Params>) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries({ q: sp.q, state: sp.state, provider: sp.provider, page: String(page), ...patch })) if (v && !(k === "page" && v === "1")) q.set(k, v);
    return q.size ? `${PATH}?${q}` : PATH;
  };
  const inState = (s: string) => codes.filter((c) => c.state === s).length;
  const drafts = inState("draft") + inState("pending_review"), paused = inState("temporarily_unavailable");
  const reported = codes.filter((c) => c.open_reports > 0).length;

  return <>
    <PageHeader title="USSD codes" subtitle="Codes published here reach the website and the phone app without an app update."
      actions={<>
        <Link href={`${PATH}/providers`} className={ghostButtonCls}>Providers</Link>
        {manage ? <><Link href={`${PATH}/import`} className={ghostButtonCls}>Add many</Link><Link href={`${PATH}/new`} className={buttonCls}>Add a code</Link></> : null}
      </>} />
    <Flash ok={sp.ok} err={sp.err} />
    {!result.ok ? <ErrorState message="USSD codes could not be loaded, or you do not have access." /> : <>
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Live" value={inState("published")} hint={`${providers.filter((p) => p.live > 0).length} providers`} href={`${PATH}?state=published`} />
        <KpiCard label="Drafts" value={drafts} hint="Not visible to anyone" href={`${PATH}?state=draft`} />
        <KpiCard label="Paused" value={paused} hint="Hidden from phones" href={`${PATH}?state=temporarily_unavailable`} />
        <KpiCard label="Reported" value={reported} hint="People said something is wrong" tone={reported ? "attention" : undefined} href={`${PATH}?state=reported`} />
      </div>
      <Toolbar>
        <form className="flex flex-wrap items-center gap-2">
          <input name="q" type="search" defaultValue={sp.q} placeholder="Name, code or provider" aria-label="Search codes" className={`${inputCls} w-56`} />
          <select name="provider" defaultValue={sp.provider ?? ""} aria-label="Provider" className={inputCls}>
            <option value="">All providers</option>
            {providers.map((p) => <option key={p.id} value={p.slug}>{p.name}</option>)}
          </select>
          <select name="state" defaultValue={sp.state ?? ""} aria-label="Status" className={inputCls}>
            <option value="">All but removed</option>
            {Object.entries(STATES).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}
            <option value="reported">Reported</option>
          </select>
          <SubmitButton native className={ghostButtonCls}>Filter</SubmitButton>
          {sp.q || sp.state || sp.provider ? <Link href={PATH} className="text-sm text-accent hover:underline">Clear</Link> : null}
        </form>
      </Toolbar>
      <Card title={`${found.length.toLocaleString("en-US")} ${found.length === 1 ? "code" : "codes"}`} padded={false}>
        {shown.length === 0 ? <EmptyState message={codes.length ? "No codes match." : "No codes yet."} hint={codes.length ? "Try another word or clear the filters." : manage ? "Choose Add a code, or Add many to paste a list." : undefined} />
          : <CodeTable key={href({})} codes={shown} from={href({})} canPublish={can(session.access, "publish_ussd_codes")} />}
      </Card>
      {found.length > SIZE ? <Pager summary={`Page ${page} of ${Math.ceil(found.length / SIZE)}`} labels={["Previous", "Next"]}
        prevHref={page > 1 ? href({ page: String(page - 1) }) : null} nextHref={page * SIZE < found.length ? href({ page: String(page + 1) }) : null} /> : null}
    </>}
  </>;
}
