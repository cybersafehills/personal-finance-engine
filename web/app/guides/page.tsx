import { PageHeader } from "../../components/PageHeader";
import { GuideList } from "../../components/guides/GuideList";
import { visibleGuides } from "../../lib/guides/definitions";
import { moreGates } from "../../lib/more-gates";
import { getActiveWorkspaceId, getUserWorkspaces } from "../../lib/queries";

export const dynamic = "force-dynamic";

export default async function GuidesPage() {
  const [workspaceId, workspaces] = await Promise.all([
    getActiveWorkspaceId(),
    getUserWorkspaces(),
  ]);
  const guides = visibleGuides(moreGates(true, workspaceId, workspaces));
  return (
    <div>
      <PageHeader
        title="Guides & help"
        subtitle="What would you like to do? Each guide takes just a few steps."
      />
      <GuideList
        guides={guides.map((g) => ({
          id: g.id,
          group: g.group,
          title: g.title,
          description: g.description,
          surface: g.surface,
          steps: g.steps,
        }))}
      />
    </div>
  );
}
