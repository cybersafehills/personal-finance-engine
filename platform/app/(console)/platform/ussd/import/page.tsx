import Link from "next/link";
import { requireSession } from "../../../../../lib/console/access";
import { can } from "../../../../../lib/console/permissions";
import { ErrorState, PageHeader, ghostButtonCls } from "../../../../../components/ui/primitives";
import { ImportForm } from "./ImportForm";

export const metadata = { title: "Add many USSD codes" };

export default async function ImportPage() {
  const session = await requireSession();
  return <>
    <PageHeader title="Add many codes" subtitle="Paste rows from a spreadsheet, or choose a CSV file. Up to 500 at a time." actions={<Link href="/platform/ussd" className={ghostButtonCls}>Cancel</Link>} />
    {can(session.access, "manage_ussd_codes") ? <ImportForm canPublish={can(session.access, "publish_ussd_codes")} /> : <ErrorState message="Your role does not allow this action." />}
  </>;
}
