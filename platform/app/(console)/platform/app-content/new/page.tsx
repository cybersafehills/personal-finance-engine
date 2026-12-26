import Link from "next/link";
import { consoleRpc, requireSession } from "../../../../../lib/console/access";
import { can } from "../../../../../lib/console/permissions";
import { EMPTY, type Content } from "../../../../../lib/console/app-content";
import { ErrorState, PageHeader, ghostButtonCls } from "../../../../../components/ui/primitives";
import { ServiceForm } from "../ServiceForm";

export const metadata = { title: "Add a service" };

export default async function NewServicePage() {
  const session = await requireSession();
  const result = await consoleRpc<Content>(session, "console_app_content");
  return <>
    <PageHeader title="Add a service" actions={<Link href="/platform/app-content" className={ghostButtonCls}>Cancel</Link>} />
    {!can(session.access, "manage_app_content") ? <ErrorState message="Your role does not allow this action." />
      : !result.ok ? <ErrorState message="Categories could not be loaded. Try again." />
      : <ServiceForm initial={EMPTY} groups={result.data.settings.content.groups} live={false} canPublish={can(session.access, "publish_app_content")} />}
  </>;
}
