import Link from "next/link";
import { notFound } from "next/navigation";
import type { Route } from "next";
import { PageHeader } from "../../../components/PageHeader";
import { visibleGuides } from "../../../lib/guides/definitions";
import { moreGates } from "../../../lib/more-gates";
import { getActiveWorkspaceId, getUserWorkspaces } from "../../../lib/queries";

export const dynamic = "force-dynamic";

export default async function GuidePage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, workspaceId, workspaces] = await Promise.all([
    params,
    getActiveWorkspaceId(),
    getUserWorkspaces(),
  ]);
  // A guide for a switched-off feature does not exist, the same as its page.
  const guide = visibleGuides(moreGates(true, workspaceId, workspaces))
    .find((g) => g.id === id);
  if (!guide) notFound();

  return (
    <div>
      <PageHeader title={guide.title} subtitle={guide.description} backHref="/guides" backLabel="Guides & help" />
      <ol className="flex flex-col gap-3">
        {guide.steps.map((step, i) => (
          <li key={step.title} className="rounded-card border border-border-subtle bg-surface p-4">
            <p className="text-xs font-medium text-text-muted">
              Step {i + 1} of {guide.steps.length}
            </p>
            <h2 className="mt-1 text-sm font-semibold text-text-primary">{step.title}</h2>
            <p className="mt-1 text-sm text-text-secondary">{step.body}</p>
            {step.link && (
              <Link
                href={step.link.href as Route}
                className="mt-2 inline-flex min-h-11 items-center text-sm font-medium text-accent hover:underline"
              >
                {step.link.label}
              </Link>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}
