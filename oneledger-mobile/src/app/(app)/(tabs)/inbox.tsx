import { useMessages } from "@/i18n/messages";
import { router } from "expo-router";
import * as Linking from "expo-linking";
import { useCallback, useState } from "react";
import { RefreshControl, SectionList, View } from "react-native";

import { fetchInbox } from "@/api/mobile-api";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ListScreen,
  useListContentStyle,
  SkeletonRows,
  StatTile,
  Text,
} from "@/components/ds";
import {
  actionKey,
  canPickCategory,
  fallbackNotice,
  kindLabel,
  transactionIdFromHref,
  webUrl,
} from "@/features/inbox/display";
import { GuideSuggestion } from "@/features/guides/GuideSuggestion";
import { groupInbox, type InboxGroup } from "@/features/inbox/grouping";
import type { InboxInlineAction, InboxItem } from "@/features/inbox/types";
import { useForecastEnabled } from "@/features/insights/useForecastEnabled";
import { InboxNotifications } from "@/features/notifications/InboxNotifications";
import {
  confirmCategory,
  dismissDuplicate,
  dismissSuggestion,
  mergeDuplicate,
  ReviewActionError,
} from "@/features/review/actions";
import { ReviewList } from "@/features/review/ReviewList";
import { formatDateTime } from "@/lib/kigali-time";
import { useQuery } from "@/hooks/useQuery";
import { config } from "@/lib/config";
import { space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";

function runAction(action: InboxInlineAction): Promise<void> {
  switch (action.type) {
    case "confirm_category":
      return confirmCategory(action.transactionId);
    case "dismiss_category":
      return dismissSuggestion(action.transactionId);
    case "dismiss_duplicate":
      return dismissDuplicate(action.transactionId);
    case "merge_duplicate":
      return mergeDuplicate(action.duplicateId, action.canonicalId);
  }
}

// Everything that needs a decision, in the order the web ranks it. The list
// is computed by the web app (it owns the feature flags and cross-domain
// read models); simple decisions are made here, the rest open the web.
// If the server endpoint is off, failing or unreachable the tab falls back to the
// direct category-review queue, so a category check is never out of reach.
export default function Inbox() {
  const listContent = useListContentStyle();
  const { colors } = useTheme();
  const msg = useMessages();
  const t = msg.activity.inbox;
  const forecastEnabled = useForecastEnabled();
  const load = useCallback(() => fetchInbox(), []);
  const { data, loading, refreshing, refresh } = useQuery(load, { cacheKey: "inbox" });
  const [decided, setDecided] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const decide = useCallback(
    async (item: InboxItem, action: InboxInlineAction) => {
      setBusy(item.id);
      setErrors((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
      try {
        await runAction(action);
        setDecided((prev) => new Set(prev).add(item.id));
        refresh();
      } catch (e) {
        const message =
          e instanceof ReviewActionError ? e.message : t.saveFailed;
        setErrors((prev) => ({ ...prev, [item.id]: message }));
      } finally {
        setBusy(null);
      }
    },
    [refresh, t],
  );

  const notice = fallbackNotice(data);
  if (notice) {
    // The retry reloads the full inbox; if it now succeeds this branch ends.
    return <ReviewList notice={notice} onRetryFullInbox={refresh} />;
  }

  const items = data?.ok ? data.inbox.items.filter((i) => !decided.has(i.id)) : [];
  const critical = items.filter((i) => i.priority === "critical").length;
  const high = items.filter((i) => i.priority === "high").length;

  return (
    <ListScreen edges={["left", "right"]}>
      <SectionList
        sections={groupInbox(items)}
        keyExtractor={(entry) => (entry.type === "group" ? entry.id : entry.item.id)}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={listContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.accent} />
        }
        ListHeaderComponent={
          <View style={{ paddingTop: space[4], gap: space[3], marginBottom: space[3] }}>
            <GuideSuggestion id="inbox" enabled={data?.ok === true} />
            {forecastEnabled ? (
              <Card style={{ gap: space[1] }}>
                <Text variant="bodyStrong">{t.outlookTitle}</Text>
                <Text variant="caption" color="textMuted">{t.outlookDetail}</Text>
                <Button label={t.openOutlook} variant="ghost" size="sm" onPress={() => router.push("/forecast")} />
              </Card>
            ) : null}
            <InboxNotifications />
            {items.length > 0 ? (
              <View style={{ flexDirection: "row", gap: space[2] }}>
                <StatTile label={t.open} value={String(items.length)} />
                <StatTile label={t.priority.critical} value={String(critical)} />
                <StatTile label={t.priority.high} value={String(high)} />
              </View>
            ) : null}
          </View>
        }
        ItemSeparatorComponent={() => <View style={{ height: space[3] }} />}
        renderSectionHeader={({ section }) => (
          <Text
            variant="bodyStrong"
            accessibilityRole="header"
            style={{ marginTop: space[4], marginBottom: space[2] }}
          >
            {section.title}
          </Text>
        )}
        renderItem={({ item: entry }) =>
          entry.type === "group" ? (
            <GroupCard group={entry} />
          ) : (
            <InboxCard
              item={entry.item}
              busy={busy === entry.item.id}
              error={errors[entry.item.id] ?? null}
              onAction={(action) => decide(entry.item, action)}
            />
          )
        }
        ListEmptyComponent={
          loading ? (
            <SkeletonRows testID="inbox-skeleton" count={4} rowHeight={88} label={t.loading} />
          ) : data && !data.ok ? (
            <EmptyState
              title={data.message}
              action={<Button label={msg.common.tryAgain} variant="secondary" onPress={refresh} />}
            />
          ) : (
            <EmptyState
              variant="setup"
              title={t.caughtUp}
              description={t.caughtUpDetail}
            />
          )
        }
      />
    </ListScreen>
  );
}

function InboxCard({
  item,
  busy,
  error,
  onAction,
}: {
  item: InboxItem;
  busy: boolean;
  error: string | null;
  onAction(action: InboxInlineAction): void;
}) {
  const t = useMessages().activity.inbox;
  const transactionId = transactionIdFromHref(item.href);
  const url = transactionId ? null : webUrl(config.apiBaseUrl, item.href);

  return (
    <Card style={{ gap: space[2] }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[1] }}>
        <Badge variant={item.priority === "critical" ? "attention" : "neutral"}>
          {item.priority === "critical" ? t.priority.critical : kindLabel(item.kind)}
        </Badge>
        {item.priority === "critical" ? <Badge variant="neutral">{kindLabel(item.kind)}</Badge> : null}
        {item.affectedCount > 1 ? <Badge variant="neutral">{t.items(item.affectedCount)}</Badge> : null}
      </View>
      <Text variant="bodyStrong">{t.server(item.title)}</Text>
      {item.description ? (
        <Text variant="label" color="textSecondary">
          {t.server(item.description)}
        </Text>
      ) : null}
      {item.actionableSince ? (
        <Text variant="caption" color="textMuted">
          {t.since(formatDateTime(item.actionableSince))}
        </Text>
      ) : null}
      {error ? (
        <Text variant="caption" color="attention" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[2] }}>
        {item.actions.map((action, index) => (
          <Button
            key={actionKey(action)}
            label={t.server(action.label)}
            variant={index === 0 ? "primary" : "secondary"}
            loading={busy && index === 0}
            disabled={busy}
            onPress={() => onAction(action)}
          />
        ))}
        {canPickCategory(item) && transactionId ? (
          <Button
            label={t.pickAnother}
            variant="ghost"
            disabled={busy}
            onPress={() => router.push({ pathname: "/category/[id]", params: { id: transactionId } })}
          />
        ) : null}
        {transactionId && !canPickCategory(item) ? (
          <Button
            label={t.open}
            variant="secondary"
            disabled={busy}
            onPress={() => router.push({ pathname: "/transaction/[id]", params: { id: transactionId } })}
          />
        ) : null}
        {url ? (
          <Button
            label={t.openOnWeb}
            variant={item.actions.length === 0 ? "secondary" : "ghost"}
            disabled={busy}
            onPress={() => Linking.openURL(url)}
          />
        ) : null}
      </View>
    </Card>
  );
}

/**
 * One card standing in for many same-kind items that all drill into the same
 * place (web GroupSummaryItem). Decisions are made on that page, not here.
 */
function GroupCard({ group }: { group: InboxGroup }) {
  const t = useMessages().activity.inbox;
  const url = webUrl(config.apiBaseUrl, group.href);
  return (
    <Card style={{ gap: space[2] }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[1] }}>
        <Badge variant={group.priority === "critical" ? "attention" : "neutral"}>
          {group.priority === "critical" ? t.priority.critical : kindLabel(group.kind)}
        </Badge>
        {group.priority === "critical" ? <Badge variant="neutral">{kindLabel(group.kind)}</Badge> : null}
      </View>
      <Text variant="bodyStrong">{`${kindLabel(group.kind)} (${group.count})`}</Text>
      <Text variant="label" color="textSecondary">
        {t.groupSummary(group.count, t.server(group.latestDescription))}
      </Text>
      {group.oldestSince ? (
        <Text variant="caption" color="textMuted">
          {t.oldestSince(formatDateTime(group.oldestSince))}
        </Text>
      ) : null}
      {url ? (
        <View style={{ flexDirection: "row" }}>
          <Button label={t.reviewAll(group.count)} onPress={() => Linking.openURL(url)} />
        </View>
      ) : null}
    </Card>
  );
}
