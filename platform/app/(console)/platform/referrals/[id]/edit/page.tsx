import Link from "next/link";
import { notFound } from "next/navigation";
import { consoleRpc, requireSession } from "../../../../../../lib/console/access";
import { can } from "../../../../../../lib/console/permissions";
import { toValues, type CampaignDetail } from "../../../../../../lib/console/referrals";
import { ErrorState, PageHeader, ghostButtonCls } from "../../../../../../components/ui/primitives";
import { CampaignForm } from "../../CampaignForm";

export const metadata = { title: "Edit referral campaign" };

export default async function EditCampaignPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const result = await consoleRpc<CampaignDetail>(session, "console_referral_campaign", { p_id: id });
  const c = result.ok ? result.data.campaign : null;
  const blocked = !result.ok ? "This campaign could not be loaded." : !can(session.access, "manage_referrals") ? "Your role does not allow this action." : c?.state === "ended" ? "This campaign has ended, so it can no longer be changed." : null;
  return <>
    <PageHeader title={c ? `Edit ${c.name}` : "Edit campaign"} actions={<Link href={`/platform/referrals/${id}`} className={ghostButtonCls}>Cancel</Link>} />
    {blocked || !c ? <ErrorState message={blocked ?? "This campaign could not be loaded."} /> : <CampaignForm id={c.id} initial={toValues(c)} started={c.launched_at !== null} />}
  </>;
}
