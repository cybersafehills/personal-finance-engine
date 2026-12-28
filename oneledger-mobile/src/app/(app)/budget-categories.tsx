import { useCallback, useRef, useState } from "react";

import { Button, Card, EmptyState, Screen, ScreenHeader, SelectField, SkeletonRows, Text } from "@/components/ds";
import { useSession } from "@/features/auth/SessionProvider";
import { ALLOCATION_TYPES, type AllocationType } from "@/features/budgets/allocation-editor";
import { canLinkCategories, loadCategoryGroups, saveCategoryGroup } from "@/features/budgets/category-groups";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { useQuery } from "@/hooks/useQuery";
import { useMessages } from "@/i18n/messages";
import { space } from "@/theme/tokens";

// Where each category counts in the budget. Until a category has a group, its spending
// stays out of the budget.
export default function BudgetCategories() {
  const msg = useMessages();
  const words = msg.planning.budgets;
  const t = words.groups;
  const { activeId } = useActiveSpace();
  const { session } = useSession();
  const userId = session?.user.id ?? null;
  const load = useCallback(async () => {
    if (!activeId || !userId) return null;
    const [rows, canLink] = await Promise.all([
      loadCategoryGroups({ workspaceId: activeId, userId }), canLinkCategories(activeId),
    ]);
    return { rows, canLink };
  }, [activeId, userId]);
  const { data, error, refresh } = useQuery(load);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<{ category: string; message: string } | null>(null);
  // A ref, not state, so two quick choices cannot start two writes before a render.
  const inFlight = useRef(false);
  const options = ALLOCATION_TYPES.map((type) => ({ value: type, label: words.allocations[type], hint: t.hints[type] }));

  async function choose(category: string, group: string | null) {
    if (inFlight.current || !activeId || !userId || !group) return;
    inFlight.current = true;
    setBusy(category);
    setProblem(null);
    const result = await saveCategoryGroup({ workspaceId: activeId, userId }, category, group as AllocationType);
    if (result !== "saved") setProblem({ category, message: result === "denied" ? t.denied : t.failed });
    refresh(); // the server is the truth either way
    inFlight.current = false;
    setBusy(null);
  }

  return (
    <Screen>
      <ScreenHeader title={t.title} subtitle={t.subtitle} />
      {error && !data ? (
        <EmptyState title={t.loadFailed} action={<Button label={msg.common.tryAgain} variant="secondary" onPress={refresh} />} />
      ) : !data ? (
        <SkeletonRows count={5} label={msg.common.loading} />
      ) : data.rows.length === 0 ? (
        <EmptyState title={t.none} description={t.noneDetail} />
      ) : (
        <>
          <Text variant="label" color="textMuted">{data.canLink ? t.laterChanges : t.denied}</Text>
          {data.rows.map((row) => (
            <Card key={row.category} style={{ gap: space[2] }}>
              <SelectField
                label={msg.activity.categoryName(row.category)}
                options={options}
                value={row.group}
                placeholder={t.notCounted}
                disabled={!data.canLink || busy !== null}
                onChange={(group) => void choose(row.category, group)}
              />
              {row.payments > 0 ? (
                <Text variant="caption" color="textMuted">{msg.activity.transactionCount(row.payments)}</Text>
              ) : null}
              {busy === row.category ? <Text variant="caption" color="textMuted" accessibilityLiveRegion="polite">{t.saving}</Text> : null}
              {problem?.category === row.category ? <Text color="attention" accessibilityRole="alert">{problem.message}</Text> : null}
            </Card>
          ))}
        </>
      )}
    </Screen>
  );
}
