import type { AssessmentRecord } from "../lib/ai/assessment";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function day(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** One stored assessment. Pure markup, so it renders on the server list and in the client flow. */
export function AiAssessmentCard({ assessment, disclaimer }: { assessment: AssessmentRecord; disclaimer: string }) {
  return (
    <article className="flex flex-col gap-2 rounded-card border border-border-subtle bg-surface p-4">
      <p className="text-xs text-text-muted">
        {day(assessment.periodStart)} to {day(assessment.periodEnd)}
      </p>
      <p className="text-sm font-medium text-text-primary">{assessment.headline}</p>
      {assessment.observations.length > 0 && (
        <ul className="list-disc pl-5 text-sm text-text-primary">
          {assessment.observations.map((o, i) => <li key={i}>{o}</li>)}
        </ul>
      )}
      <p className="text-xs text-text-muted">{disclaimer}</p>
    </article>
  );
}
