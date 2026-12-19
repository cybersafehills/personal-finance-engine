import { notFound } from "next/navigation";
import { PageHeader } from "../../../components/PageHeader";
import { EmptyState } from "../../../components/EmptyState";
import { AiAssessmentFlow } from "../../../components/AiAssessmentFlow";
import { AiAssessmentCard } from "../../../components/AiAssessmentCard";
import { listAiAssessments } from "../../../lib/ai/assessment-server";
import { isAiAssessmentEnabled } from "../../../lib/ai/assessment-flag";
import { ASSESSMENT_DISCLAIMER } from "../../../lib/ai/assessment";
import { getActiveWorkspace } from "../../../lib/queries";

export const dynamic = "force-dynamic";

export default async function AiAssessmentPage() {
  if (!isAiAssessmentEnabled()) notFound();

  const [workspace, assessments] = await Promise.all([getActiveWorkspace(), listAiAssessments()]);
  const unavailable = !workspace
    ? "Choose a Space first."
    : workspace.role === "viewer"
    ? "Viewers can't request an assessment in this Space."
    : workspace.kind === "household"
    ? "AI assessments aren't available for shared household Spaces yet."
    : null;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Assess my finances"
        subtitle="A short AI-written reading of the last 30 days in this Space."
        backHref="/reports"
        backLabel="Reports"
      />

      {unavailable
        ? <EmptyState title="Not available here" description={unavailable} />
        : <AiAssessmentFlow disclaimer={ASSESSMENT_DISCLAIMER} />}

      <section className="flex flex-col gap-3">
        <h2 className="text-base font-semibold text-text-primary">Past assessments</h2>
        {assessments.length === 0
          ? <p className="text-sm text-text-muted">No assessments yet.</p>
          : assessments.map((a) => <AiAssessmentCard key={a.id} assessment={a} disclaimer={ASSESSMENT_DISCLAIMER} />)}
      </section>
    </div>
  );
}
