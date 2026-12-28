import { FoldFigure } from "@/components/brand/FoldFigure";
import { PartnerPlacement } from "@/features/partners/PartnerOfferCard";
import { GuideSuggestion } from "@/features/guides/GuideSuggestion";
import { GuideAnchor } from "@/features/guides/GuideAnchor";
import * as Linking from "expo-linking";
import { router } from "expo-router";
import { useCallback, type ReactNode } from "react";
import { Platform, View } from "react-native";

import { useSession } from "@/features/auth/SessionProvider";
import { PlanGoals } from "@/features/goals/PlanGoals";
import { PlanRecurring } from "@/features/recurring/PlanRecurring";
import { usePrivacy } from "@/features/privacy/PrivacyProvider";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { BudgetDrafts } from "./BudgetDrafts";
import { AllocationEditor } from "./AllocationEditor";
import { canEditAllocations } from "./allocation-editor";
import { canLinkCategories } from "./category-groups";
import { fetchBudgets } from "@/api/mobile-api";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ProgressBar,
  Screen,
  ScreenHeader,
  SkeletonBlock,
  Text,
  type ProgressTone,
} from "@/components/ds";
import {
  barFraction,
  paceLabel,
  periodLabel,
  statusDisplay,
  totals,
  worstStatus,
} from "@/features/budgets/display";
import type { Budget, BudgetAllocation } from "@/features/budgets/types";
import { useQuery } from "@/hooks/useQuery";
import { config } from "@/lib/config";
import { formatMoney } from "@/lib/money";
import { radii, space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { useMessages } from "@/i18n/messages";
import { bearerText } from "@/features/bills/server-words";
import { alertText, allocationText } from "./words";

const money = (minor: number, currency: Budget["currency"]) =>
  formatMoney(BigInt(Math.round(minor)), currency);

const tone = (status: BudgetAllocation["status"]): ProgressTone =>
  status === "healthy" ? "positive" : status === "insufficient_data" ? "accent" : "attention";

// Your active budget, with how each part of it is going. The figures come
// from the web's canonical budget actuals.
export function BudgetsView({ embedded = false }: { embedded?: boolean }) {
  const m = useMessages();
  const words = m.planning.budgets;
  const load = useCallback(() => fetchBudgets(), []);
  const { data, loading, error, refresh } = useQuery(load, { cacheKey: "budgets" });
  const { activeId } = useActiveSpace();
  const { session } = useSession();
  const loadPermission = useCallback(() => activeId ? canEditAllocations(activeId) : Promise.resolve(false), [activeId]);
  const { data: canEdit } = useQuery(loadPermission, "budget-edit");
  const loadLinking = useCallback(() => activeId ? canLinkCategories(activeId) : Promise.resolve(false), [activeId]);
  const { data: canLink } = useQuery(loadLinking, "budget-link-categories");
  const showDrafts = Platform.OS !== "web" && canEdit === true && !!activeId && !!session;

  return (
    <Screen edges={embedded ? ["left", "right"] : undefined}>
      {/* As the Plan tab, its name is in the tab header. */}
      {embedded ? null : <ScreenHeader title={words.title} subtitle={words.subtitle} guideId="page-budget" />}
      {showDrafts && activeId && session ? (
        <BudgetDrafts key={`${session.user.id}:${activeId}`} scope={{ userId: session.user.id, workspaceId: activeId }} onActivated={refresh} />
      ) : null}

      {/* A slim sponsored bar right under the header, where it is seen without scrolling. */}
      {embedded ? <PartnerPlacement id="plan" ready={data?.ok === true && data.budgets.length > 0}/> : null}
      <GuideSuggestion id="plan" enabled={data?.ok === true} />
      {loading && !data ? (
        <SkeletonBlock testID="plan-skeleton" height={220} radius={radii.card} />
      ) : error ? (
        <EmptyState title={words.loadFailed} action={<Button label={m.common.tryAgain} variant="secondary" onPress={refresh} />} />
      ) : data && !data.ok ? (
        <EmptyState
          title={bearerText(data.message, "budget")}
          action={
            data.reason === "unavailable" ? undefined : (
              <Button label={m.common.tryAgain} variant="secondary" onPress={refresh} />
            )
          }
        />
      ) : data && data.budgets.length === 0 ? (
        <EmptyState
          variant="setup"
          illustration={<FoldFigure pose="seated" height={104} />}
          title={words.emptyTitle}
          description={showDrafts ? words.emptyDrafts : words.emptyWeb}
          action={
            !showDrafts && config.apiBaseUrl ? (
              <Button
                label={words.createOnWeb}
                variant="secondary"
                onPress={() => Linking.openURL(`${config.apiBaseUrl}/budgets/new`)}
              />
            ) : undefined
          }
        />
      ) : data ? (
        data.budgets.map((budget, index) => (
          <BudgetCard key={`${activeId}:${budget.id}`} budget={budget} guideEnabled={index === 0} canLink={canLink === true}>
            {canEdit && activeId && session ? (
              <AllocationEditor userId={session.user.id} workspaceId={activeId} budgetId={budget.id} onSaved={refresh} />
            ) : null}
          </BudgetCard>
        ))
      ) : null}

      {embedded && activeId ? <PlanGoals key={activeId} workspaceId={activeId} /> : null}
      {embedded && activeId ? <PlanRecurring key={`recurring:${activeId}`} workspaceId={activeId} /> : null}
    </Screen>
  );
}

function BudgetCard({ budget, children, guideEnabled = false, canLink }: { budget: Budget; children?: ReactNode; guideEnabled?: boolean; canLink: boolean }) {
  // Like the drafts above and Home's budget card: the eye hides amounts here too.
  // Status badges stay; bars and alert wording go, since both give amounts away.
  const { amountsHidden } = usePrivacy();
  const m = useMessages();
  const words = m.planning.budgets;
  const { colors } = useTheme();
  const shown = (minor: number) => (amountsHidden ? "••••••" : money(minor, budget.currency));
  const sum = totals(budget.allocations);
  const worst = statusDisplay(worstStatus(budget.allocations));
  const pace = paceLabel(budget.elapsedFraction);
  // Beside the alert that says spending is left out when there is one, otherwise with the budget's other settings.
  const leftOut = budget.unmappedCount > 0;
  const chooseGroups = canLink ? (
    <Button label={words.groups.open} variant={leftOut ? "primary" : "secondary"} onPress={() => router.push("/budget-categories")} />
  ) : null;

  return (
    <>
      <GuideAnchor id="budget-progress" enabled={guideEnabled}><Card style={{ gap: space[3] }}>
        <View style={{ gap: 2 }}>
          <Text variant="heading">{budget.name}</Text>
          <Text variant="label" color="textMuted">
            {periodLabel(budget.periodStart, budget.periodEnd)}
            {pace ? ` · ${pace}` : ""}
          </Text>
        </View>
        <View style={{ flexDirection: "row" }}>
          <Badge variant={worst.variant}>{worst.label}</Badge>
        </View>
        <Text variant="title" tabular>
          {shown(sum.actualMinor)}
          <Text variant="label" color="textMuted">{words.of(shown(sum.targetMinor))}</Text>
        </Text>
        {amountsHidden ? <Text variant="label" color="textMuted">{m.planning.amountsHidden}</Text> : <>
          <ProgressBar
            fraction={sum.percentUsed === null ? 0 : sum.percentUsed / 100}
            tone={worst.variant === "attention" ? "attention" : "accent"}
            label={words.usedLabel(budget.name)}
          />
          <Text variant="label" color="textSecondary" tabular>
            {sum.remainingMinor >= 0
              ? words.left(money(sum.remainingMinor, budget.currency))
              : words.over(money(-sum.remainingMinor, budget.currency))}
          </Text>
        </>}
        {children}
        {leftOut ? null : chooseGroups}
      </Card>

      </GuideAnchor>
      {budget.alerts.length > 0 ? (
        <Card style={{ gap: space[2] }}>
          <Text variant="label" color="textSecondary">
            {words.worthALook}
          </Text>
          {amountsHidden ? <Text variant="label" color="textMuted">{words.showAmounts}</Text> : budget.alerts.map((alert) => (
            <Text
              key={alert.id}
              variant="label"
              color={alert.severity === "info" ? "textSecondary" : "attention"}
            >
              {alertText(alert)}
            </Text>
          ))}
          {leftOut ? chooseGroups : null}
          {budget.uncategorizedCount > 0 ? (
            <Button
              label={words.categorise}
              variant="secondary"
              onPress={() => router.push("/transactions")}
            />
          ) : null}
        </Card>
      ) : null}

      {budget.allocations.length ? <Card style={{ gap: space[3] }}>
        {budget.allocations.map((a, index) => {
          const status = statusDisplay(a.status);
          return (
            <View key={a.type} style={[{ gap: space[2] }, index > 0 && { borderTopWidth: 1, borderTopColor: colors.borderSubtle, paddingTop: space[3] }]}>
              <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: space[2] }}>
                <Text variant="bodyStrong">{allocationText(a)}</Text>
                <Badge variant={status.variant}>{status.label}</Badge>
              </View>
              {amountsHidden ? <Text variant="label" color="textMuted">{m.planning.amountsHidden}</Text> : <>
                <ProgressBar
                  fraction={barFraction(a)}
                  tone={tone(a.status)}
                  label={words.usedLabel(allocationText(a))}
                />
                <Text variant="label" color="textSecondary" tabular>
                  {words.spentOf(money(a.actualMinor, budget.currency), money(a.targetMinor, budget.currency),
                    a.remainingMinor >= 0
                      ? words.left(money(a.remainingMinor, budget.currency))
                      : words.over(money(-a.remainingMinor, budget.currency)))}
                </Text>
                {a.projectedMinor !== null ? (
                  <Text variant="caption" color="textMuted" tabular>
                    {words.projection(money(a.projectedMinor, budget.currency))}
                  </Text>
                ) : null}
              </>}
            </View>
          );
        })}
      </Card> : null}
    </>
  );
}
