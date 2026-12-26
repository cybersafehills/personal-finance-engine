import Link from "next/link";
import { consoleRpc, requireSession } from "../../../../../lib/console/access";
import { can } from "../../../../../lib/console/permissions";
import { fromSettings, type Content } from "../../../../../lib/console/app-content";
import { formatDate } from "../../../../../lib/format";
import { Flash } from "../../../../../components/ui/Flash";
import { Card, DataTable, ErrorState, PageHeader, ghostButtonCls } from "../../../../../components/ui/primitives";
import { SettingsForm } from "./SettingsForm";

export const metadata = { title: "Codes, amounts and categories" };
export const dynamic = "force-dynamic";

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const session = await requireSession();
  const [result, sp] = await Promise.all([consoleRpc<Content>(session, "console_app_content"), searchParams]);
  if (!result.ok) return <><PageHeader title="Codes, amounts and categories" /><ErrorState message="App content could not be loaded, or you do not have access." /></>;
  const { settings, services, history } = result.data, publish = can(session.access, "publish_app_content");
  return <>
    <PageHeader title="Codes, amounts and categories" subtitle={publish ? "Published together. Phones get them the next time the app is opened." : "Only the Platform Owner can change these."}
      actions={<Link href="/platform/app-content" className={ghostButtonCls}>All services</Link>} />
    <Flash ok={sp.ok} err={sp.err} />
    <SettingsForm key={settings.version} version={settings.version} initial={fromSettings(settings.content)} canPublish={publish} used={services.filter((s) => s.state !== "removed").map((s) => s.group_id)} />
    <Card title="History" className="mt-4" padded={false}>
      <DataTable caption="Changes to these values" columns={["Version", "Reason", "Date"]}>
        {history.map((h) => <tr key={h.version}><td className="px-3 py-2.5 tabular-nums">{h.version}</td><td className="px-3 py-2.5 text-text-2">{h.reason}</td><td className="whitespace-nowrap px-3 py-2.5 text-text-2">{formatDate(h.at)}</td></tr>)}
      </DataTable>
    </Card>
  </>;
}
