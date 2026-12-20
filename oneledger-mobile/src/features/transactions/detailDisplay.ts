// Pure display rules for the transaction detail screen. Mirrors the web page
// (web/app/transactions/[id]/page.tsx) so the two say the same thing.

export type AllocationStatus = "allocated" | "needs_space" | "needs_attribution";
export type WorkspaceKind = "personal" | "household" | "organization";

export type TransactionContext = {
  workspaceId: string;
  workspaceName: string | null;
  /** null when the Space could not be read: never assumed to be personal. */
  workspaceKind: WorkspaceKind | null;
  sourceName: string | null;
  sourceProvider: string | null;
  sourceMaskedIdentifier: string | null;
  sourceOwnerUserId: string | null;
  performedByUserId: string | null;
  recordCreatedByUserId: string | null;
  ingestionConnectionLabel: string | null;
  allocationStatus: AllocationStatus;
  categorySource: string | null;
  /** Whose spending a household transaction is: null = never decided. */
  attributionType: "shared" | "member" | "split" | "unassigned" | null;
  attributedUserId: string | null;
};

export type CategoryHistoryEntry = {
  id: string;
  previous_category: string | null;
  new_category: string | null;
  decision_reason: string | null;
  actor_type: string;
  created_at: string;
};

export type Member = { userId: string; displayName: string | null };

/** Why the category is what it is, in a sentence. */
export function categoryReason(latestDecisionReason: string | null, source: string | null): string {
  if (latestDecisionReason) return latestDecisionReason;
  if (source === "manual") return getMessages().activity.detail.reasonManual;
  if (source === "rule") return getMessages().activity.detail.reasonRule;
  if (source === "ai") return getMessages().activity.detail.reasonAi;
  if (source === "system") return getMessages().activity.detail.reasonSystem;
  return getMessages().activity.detail.reasonNone;
}

export function directionLabel(direction: string): string {
  const t = getMessages().activity.detail;
  return direction === "in" ? t.moneyIn : direction === "out" ? t.moneyOut : t.neutral;
}

/** What the user must do about a transaction whose Space or attribution isn't settled, or null. */
export function attentionMessage(status: AllocationStatus | null | undefined): string | null {
  if (!status || status === "allocated") return null;
  const t = getMessages().activity.detail;
  return status === "needs_attribution" ? t.needsAttributionMessage : t.needsSpaceMessage;
}

/** Same rule as the web: a known name, else "You" for yourself, else "A member"; no id at all is "Someone". */
export function memberName(userId: string | null, members: readonly Member[], selfUserId: string | null): string {
  const t = getMessages().activity;
  if (!userId) return t.someone;
  const named = members.find((m) => m.userId === userId)?.displayName;
  if (named) return named;
  return userId === selfUserId ? t.you : t.aMember;
}

export type WhereRow = { label: string; value: string };

/** The "Where this came from" rows, in the web's order, omitting what isn't known. */
export function whereFromRows(
  context: TransactionContext,
  members: readonly Member[],
  selfUserId: string | null,
): WhereRow[] {
  const household = context.workspaceKind === "household";
  const t = getMessages().activity.detail;
  const rows: WhereRow[] = [];

  if (context.workspaceName) rows.push({ label: t.space, value: context.workspaceName });

  if (context.sourceName) {
    let from = lookup(t.providers, context.sourceProvider ?? "") ?? context.sourceName;
    if (context.sourceMaskedIdentifier) from += ` · ${context.sourceMaskedIdentifier}`;
    if (household && context.sourceOwnerUserId && context.sourceOwnerUserId !== selfUserId) {
      from += ` · ${t.membersAccount(memberName(context.sourceOwnerUserId, members, selfUserId))}`;
    }
    rows.push({ label: t.from, value: from });
  }

  if (household && context.performedByUserId) {
    rows.push({ label: t.paidBy, value: memberName(context.performedByUserId, members, selfUserId) });
  }
  if (
    household &&
    context.recordCreatedByUserId &&
    context.recordCreatedByUserId !== context.performedByUserId
  ) {
    rows.push({ label: t.addedBy, value: memberName(context.recordCreatedByUserId, members, selfUserId) });
  }
  if (context.ingestionConnectionLabel) {
    rows.push({ label: t.importedVia, value: context.ingestionConnectionLabel });
  }
  return rows;
}

/** "Uncategorized → Food · you". The date is added by the screen. */
export function historyLine(entry: CategoryHistoryEntry): { change: string; actor: string } {
  const { activity } = getMessages();
  return {
    change: `${activity.categoryName(entry.previous_category ?? "Uncategorized")} → ${activity.categoryName(entry.new_category ?? "Uncategorized")}`,
    actor: entry.actor_type === "user" ? activity.detail.actorYou : activity.detail.actorSystem,
  };
}import { getMessages, lookup } from "@/i18n/messages";

