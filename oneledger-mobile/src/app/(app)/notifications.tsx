import { useMessages } from "@/i18n/messages";
import { router } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { FlatList, Pressable, RefreshControl, View } from "react-native";

import { FoldFigure } from "@/components/brand/FoldFigure";
import { foldPoseForNotification } from "@/components/brand/fold";
import {
  Button,
  EmptyState,
  ListScreen,
  useListContentStyle,
  ScreenHeader,
  Text,
} from "@/components/ds";
import {
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type NotificationRow,
} from "@/features/notifications/queries";
import { groupByTitle, type NotificationGroup } from "@/features/notifications/grouping";
import { pushTarget } from "@/features/push/push-routing";
import { useQuery } from "@/hooks/useQuery";
import { formatDateTime } from "@/lib/kigali-time";
import { radii, space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { EngagementSettings } from "@/features/notifications/EngagementSettings";

export default function NotificationsScreen() {
  const { colors } = useTheme();
  const listContent = useListContentStyle();
  const msg = useMessages();
  const t = msg.insights.notifications;
  const load = useCallback(() => getNotifications(), []);
  const { data, loading, refreshing, error, refresh } = useQuery(load);
  const unreadCount = (data ?? []).filter((row) => row.readAt === null).length;
  const hasUnread = unreadCount > 0;
  const groups = useMemo(() => groupByTitle(data ?? []), [data]);

  const [notice, setNotice] = useState<string | null>(null);

  async function open(row: NotificationRow) {
    setNotice(null);
    // A failed write must not stop the person reaching what the notification is about.
    if (row.readAt === null) await markNotificationRead(row.id).catch(() => setNotice(t.markReadFailed));
    const target = pushTarget({
      resourceType: row.resourceType,
      resourceId: row.resourceId,
    });
    // Anything without its own screen just gets marked read in place.
    if (target.pathname === "/notifications") refresh();
    else router.push(target);
  }

  async function markRead(row: NotificationRow) {
    setNotice(null);
    try { await markNotificationRead(row.id); } catch { setNotice(t.markReadFailed); }
    refresh();
  }

  return (
    <ListScreen>
      <FlatList
        data={groups}
        keyExtractor={(group) => group.first.id}
        contentContainerStyle={listContent}
        ItemSeparatorComponent={() => <View style={{ height: space[2] }} />}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.accent} />
        }
        ListHeaderComponent={
          <View style={{ paddingTop: space[4], marginBottom: space[2] }}>
            <ScreenHeader
              title={t.title}
            />
            <View style={{ marginBottom: space[5], gap: space[4] }}><EngagementSettings /></View>
            <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: space[2], minHeight: 44 }}>
              <View style={{ flexDirection: "row", alignItems: "baseline", gap: space[2] }}>
                <Text variant="heading" accessibilityRole="header">{t.inbox}</Text>
                {hasUnread ? <Text variant="label" color="textMuted">{t.unreadCount(unreadCount)}</Text> : null}
              </View>
              {hasUnread ? (
                <Button
                  label={t.markAll}
                  variant="ghost"
                  size="sm"
                  onPress={async () => {
                    setNotice(null);
                    try { await markAllNotificationsRead(); } catch { setNotice(t.markReadFailed); }
                    refresh();
                  }}
                />
              ) : null}
            </View>
            {notice ? (
              <Text variant="label" color="danger" accessibilityRole="alert" style={{ marginTop: space[2] }}>{notice}</Text>
            ) : null}
          </View>
        }
        renderItem={({ item }) => (
          <GroupItem group={item} onOpen={open} onMarkRead={markRead} />
        )}
        ListEmptyComponent={
          loading ? (
            <Text variant="label" color="textMuted">
              {msg.common.loading}
            </Text>
          ) : error ? (
            <EmptyState
              title={error}
              action={<Button label={msg.common.tryAgain} variant="secondary" onPress={refresh} />}
            />
          ) : (
            <EmptyState
              variant="setup"
              illustration={<FoldFigure pose="seated" height={88} />}
              title={t.emptyTitle}
              description={t.emptyBody}
            />
          )
        }
      />
    </ListScreen>
  );
}

function GroupItem({
  group,
  onOpen,
  onMarkRead,
}: {
  group: NotificationGroup;
  onOpen: (row: NotificationRow) => void;
  onMarkRead: (row: NotificationRow) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const t = useMessages().insights.notifications;
  const unreadRest = group.rest.filter((row) => row.readAt === null).length;
  return (
    <View style={{ gap: space[2] }}>
      <Row row={group.first} onOpen={onOpen} onMarkRead={onMarkRead} />
      {group.rest.length > 0 && !expanded ? (
        <Button
          label={t.showEarlier(group.rest.length, unreadRest)}
          variant="ghost"
          onPress={() => setExpanded(true)}
        />
      ) : null}
      {expanded
        ? group.rest.map((row) => (
            <Row key={row.id} row={row} onOpen={onOpen} onMarkRead={onMarkRead} />
          ))
        : null}
    </View>
  );
}

function Row({
  row,
  onOpen,
  onMarkRead,
}: {
  row: NotificationRow;
  onOpen: (row: NotificationRow) => void;
  onMarkRead: (row: NotificationRow) => void;
}) {
  const { colors } = useTheme();
  const t = useMessages().insights.notifications;
  const unread = row.readAt === null;
  const fold = foldPoseForNotification(row.eventKey);
  return (
    <View
      style={{
        backgroundColor: colors.surface,
        borderRadius: radii.card,
        borderWidth: 1,
        borderColor: unread ? colors.accent : colors.borderSubtle,
        padding: space[4],
        gap: space[1],
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={unread ? t.unreadA11y(row.title) : row.title}
        onPress={() => onOpen(row)}
        style={{ gap: space[1] }}
      >
        {fold ? <FoldFigure pose={fold} height={44} /> : null}
        <Text variant="bodyStrong">{row.title}</Text>
        {row.body ? (
          <Text variant="label" color="textSecondary">
            {row.body}
          </Text>
        ) : null}
      </Pressable>
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", columnGap: space[2] }}>
        <Text variant="caption" color="textMuted">
          {unread ? t.newPrefix : ""}
          {formatDateTime(row.createdAt)}
        </Text>
        {unread ? (
          <Button
            label={t.markRead}
            variant="ghost"
            size="sm"
            accessibilityLabel={t.markReadA11y(row.title)}
            onPress={() => onMarkRead(row)}
          />
        ) : null}
      </View>
    </View>
  );
}
