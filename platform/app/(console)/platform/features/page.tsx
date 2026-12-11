import { FeatureList } from "../../../../components/FeatureList";
import { ErrorState, KpiCard, PageHeader } from "../../../../components/ui/primitives";
import { LiveRefresh } from "../../../../components/LiveRefresh";
import { consoleRpc, requireSession } from "../../../../lib/console/access";
import { buildFeatures, type Controls } from "../../../../lib/console/controls";

export const metadata = { title: "Feature Management" };

export default async function FeaturesPage() {
  const res = await consoleRpc<Controls>(await requireSession(), "console_platform_controls");
  if (!res.ok) return (<><PageHeader title="Feature Management" /><ErrorState message={res.reason === "denied" ? "Your role does not include feature management." : "The feature registry could not be loaded."} /></>);
  const features = buildFeatures(res.data);
  const areas = [...new Set(features.map((f) => f.area))];
  const on = features.filter((f) => f.on).length;
  return (
    <>
      <PageHeader title="Feature Management" subtitle="Every real switch on the platform, read live from the database. Switches that are safe to change in the console link to the page that changes them, with an audit entry. Release-managed switches are shown so nothing is hidden."
        actions={<LiveRefresh />} />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-3">
        <KpiCard label="Switches" value={features.length} hint={`${areas.length} areas`} />
        <KpiCard label="On" value={on} hint={on === 0 ? "Everything optional is off" : "Live for customers"} />
        <KpiCard label="Console-managed" value={features.filter((f) => f.managedBy === "console").length} hint="Changeable here, audited" />
      </div>
      <FeatureList features={features} />
    </>
  );
}
