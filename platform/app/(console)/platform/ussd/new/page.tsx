import Link from "next/link";
import { consoleRpc, requireSession } from "../../../../../lib/console/access";
import { can } from "../../../../../lib/console/permissions";
import { EMPTY, type Directory } from "../../../../../lib/console/ussd";
import { ErrorState, PageHeader, ghostButtonCls } from "../../../../../components/ui/primitives";
import { CodeForm } from "../CodeForm";

export const metadata = { title: "Add a USSD code" };

export default async function NewCodePage({ searchParams }: { searchParams: Promise<{ provider?: string }> }) {
  const session = await requireSession();
  const [result, sp] = await Promise.all([consoleRpc<Directory>(session, "console_ussd_directory"), searchParams]);
  const provider = result.ok ? result.data.providers.find((p) => p.slug === sp.provider) : undefined;
  return <>
    <PageHeader title="Add a USSD code" subtitle="Provider not in the list? Add it under Providers first." actions={<>
      <Link href="/platform/ussd/providers" className={ghostButtonCls}>Providers</Link><Link href="/platform/ussd" className={ghostButtonCls}>Cancel</Link></>} />
    {!can(session.access, "manage_ussd_codes") ? <ErrorState message="Your role does not allow this action." />
      : !result.ok ? <ErrorState message="Providers could not be loaded. Try again." />
      : <CodeForm initial={{ ...EMPTY, provider_id: provider?.id ?? "", networks: provider?.networks ?? [] }} providers={result.data.providers} live={false} canPublish={can(session.access, "publish_ussd_codes")}
          others={result.data.codes.filter((c) => c.state !== "archived").map((c) => ({ code: c.code, name: c.name, provider: c.provider_name }))} />}
  </>;
}
