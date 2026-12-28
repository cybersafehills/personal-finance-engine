import Feather from "@expo/vector-icons/Feather";
import { router } from "expo-router";
import { useRef, useState, type ReactNode } from "react";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ListGroup, ListRow, Text } from "@/components/ds";
import { useSession } from "@/features/auth/SessionProvider";
import { GuideAnchor } from "@/features/guides/GuideAnchor";
import { TrackingRing } from "@/features/ios-shortcuts/TrackingRing";
import { useMinimalMode } from "@/features/app-experience/MinimalTheme";
import { BalanceIsland } from "@/features/pay/BalanceIsland";
import { getUnreadNotificationCount } from "@/features/notifications/queries";
import { AccountAvatar } from "@/features/profile/Avatar";
import { ThemeCycleButton } from "@/features/settings/ThemeCycleButton";
import { inboxAccessibilityLabel } from "@/features/shell/badge";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { kindLabel } from "@/features/spaces/spaces";
import { getReviewQueueCount } from "@/features/transactions/queries";
import { useQuery } from "@/hooks/useQuery";
import { haptic } from "@/motion/haptics";
import { SyncStatusChip } from "@/offline/SyncStatusChip";
import { radii, space } from "@/theme/tokens";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";

import { HEADER_CONTROL, HeaderButton } from "./HeaderButton";
import { ProfileMenu } from "./ProfileMenu";
import { useMessages } from "@/i18n/messages";

// The one bar at the top of every tab.
//
//   left   where you are: the page's name (Home shows you instead)
//   right  [this page's own action]  [Inbox]  Notifications
//
// Notifications never moves. Home and More stay simple, by the owner's choice: no Inbox on
// either, and no Space menu under More's name. The page's own action is search on Home, add on
// Transactions and theme on More. Pages opened from a tab use the phone's own bar (back arrow
// and title) instead.

export type TabPage = "index" | "pay" | "transactions" | "plan" | "inbox" | "more";
/** How long your picture is held before its menu opens. */
const HOLD_MS = 500;
const REFRESH = { refreshIntervalMs: 60_000 };

function searchTransactions() {
  const request = String(Date.now());
  router.navigate({ pathname: "/transactions", params: { focusSearch: request, reset: request, accountId: "", walletName: "", category: "", period: "all" } });
}

function actions(t: ReturnType<typeof useMessages>["insights"]["shell"]): Partial<Record<TabPage, ReactNode>> {
  return {
    index: <HeaderButton icon="search" label={t.searchTransactions} onPress={searchTransactions} />,
    transactions: <HeaderButton icon="plus" label={t.addTransaction} onPress={() => router.push("/add-transaction")} />,
    more: <ThemeCycleButton />,
  };
}

export function TabHeader({ page }: { page: TabPage }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const t = useMessages().insights.shell;
  const islandHere = useMinimalMode() && page === "index";
  // Read again while the tab is showing: a notification that arrives in the app changes the count without any navigation.
  const { data: unread } = useQuery(getUnreadNotificationCount, { ...REFRESH, cacheKey: "shell:unread" });

  return (
    <View testID="tab-header" style={{ paddingTop: insets.top, backgroundColor: page === "more" ? colors.menuCanvas : colors.background }}>
      <View style={styles.row}>
        {islandHere ? (
          <>
            {/* Minimal Home: picture and tracking on the left, the balance island in the middle. */}
            <View style={styles.startTight}><You /></View>
            <View style={styles.middle}><BalanceIsland stacked testID="home-balance-island" /></View>
          </>
        ) : (
          <View style={styles.start}>{page === "index" ? <You /> : <PageName page={page} />}</View>
        )}
        {actions(t)[page]}
        {page === "index" || page === "more" ? null : <InboxButton selected={page === "inbox"} />}
        <HeaderButton
          role="link"
          icon="bell"
          label={unread ? t.notificationsUnread(unread) : t.notifications}
          count={unread ?? 0}
          onPress={() => router.push("/notifications")}
        />
      </View>
    </View>
  );
}

function InboxButton({ selected }: { selected: boolean }) {
  const { data: review } = useQuery(getReviewQueueCount, { ...REFRESH, cacheKey: "shell:review" });
  return (
    <GuideAnchor id="review-queue">
      <HeaderButton icon="inbox" label={inboxAccessibilityLabel(review ?? 0)} count={review ?? 0} selected={selected} onPress={() => router.navigate("/inbox")} />
    </GuideAnchor>
  );
}

/** Home: your picture (tap for your profile, hold for a short menu), the tracking invitation while it is needed, and sync news. */
function You() {
  const styles = useStyles();
  const t = useMessages().insights.shell;
  const { session } = useSession();
  const meta = session?.user.user_metadata;
  const name = [meta?.full_name, meta?.name].find((value): value is string => typeof value === "string") ?? t.you;
  const [menuOpen, setMenuOpen] = useState(false);
  const pressedAt = useRef<number | null>(null);
  const openMenu = () => { haptic("medium"); setMenuOpen(true); };
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t.profile}
        accessibilityHint={t.profileHoldHint}
        accessibilityActions={[{ name: "menu", label: t.profileMenu }]}
        onAccessibilityAction={({ nativeEvent }) => { if (nativeEvent.actionName === "menu") openMenu(); }}
        onPressIn={({ nativeEvent }) => { pressedAt.current = nativeEvent.timestamp; }}
        onPress={({ nativeEvent }) => {
          // While the app is still starting, a hold can arrive late and look like a tap: the finger's own times tell them apart.
          const held = pressedAt.current === null ? 0 : nativeEvent.timestamp - pressedAt.current;
          if (held >= HOLD_MS) openMenu(); else router.push("/profile");
        }}
        onLongPress={openMenu}
        delayLongPress={HOLD_MS}
        style={({ pressed }) => [styles.avatar, pressed && styles.avatarPressed]}
      >
        <AccountAvatar fallbackName={name} size={HEADER_CONTROL} />
      </Pressable>
      <ProfileMenu visible={menuOpen} onClose={() => setMenuOpen(false)} />
      <TrackingRing />
      <View style={styles.shrink}><SyncStatusChip /></View>
    </>
  );
}

function PageName({ page }: { page: Exclude<TabPage, "index"> }) {
  const styles = useStyles();
  const t = useMessages().insights.shell;
  const minimal = useMinimalMode();
  const { colors } = useTheme();
  const { spaces, active } = useActiveSpace();
  const [open, setOpen] = useState(false);
  return (
    <>
      <GuideAnchor id={`page-${page}`} style={styles.shrink}>
        <Text variant="title" accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit>{minimal && page === "transactions" ? t.activity : t[page]}</Text>
        {/* Which Space this page is about, only when there is more than one. More is not about a Space. */}
        {page !== "more" && spaces.length > 1 && active ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t.spaceA11y(active.name)} hitSlop={{ top: 4, bottom: 10, left: 8, right: 8 }} onPress={() => setOpen(true)} style={styles.spaceLink}>
            <Text variant="caption" color="accent" numberOfLines={1} style={styles.shrink}>{active.name}</Text>
            <Feather name="chevron-down" size={14} color={colors.accent} />
          </Pressable>
        ) : null}
      </GuideAnchor>
      <View style={styles.shrink}><SyncStatusChip /></View>
      <SpaceSheet visible={open} onClose={() => setOpen(false)} />
    </>
  );
}

function SpaceSheet({ visible, onClose }: { visible: boolean; onClose(): void }) {
  const styles = useStyles();
  const t = useMessages().insights.shell;
  const { spaces, active, setActive } = useActiveSpace();
  const go = (path: "/create-space" | "/space-members") => { onClose(); router.push(path); };
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.scrim} onAccessibilityEscape={onClose}>
        {/* Behind the sheet, never around it: iOS reads a button and everything inside it as one item. */}
        <Pressable accessibilityRole="button" accessibilityLabel={t.closeMenu} style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={styles.sheet}>
          <Text variant="heading" accessibilityRole="header">{t.chooseSpace}</Text>
          <View style={styles.spaces} accessibilityRole="radiogroup">
            {spaces.map((item) => {
              const selected = item.id === active?.id;
              return (
                <Pressable
                  key={item.id}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`${item.name}, ${kindLabel(item.kind)}`}
                  onPress={() => { setActive(item.id); onClose(); }}
                  style={[styles.spaceRow, selected && styles.spaceRowSelected]}
                >
                  <Text variant="bodyStrong" numberOfLines={1} style={styles.spaceName}>{item.name}</Text>
                  <Text variant="caption" color="textMuted">{kindLabel(item.kind)}</Text>
                </Pressable>
              );
            })}
          </View>
          <ListGroup>
            <ListRow icon="users" label={t.spaceMembers} onPress={() => go("/space-members")} />
            <ListRow icon="plus-circle" label={t.createSpace} onPress={() => go("/create-space")} />
          </ListGroup>
        </View>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  row: { minHeight: 60, flexDirection: "row", alignItems: "center", gap: space[2], paddingHorizontal: space[4], paddingVertical: space[2], width: "100%", maxWidth: 480, alignSelf: "center" },
  start: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: space[2] },
  startTight: { flexShrink: 0, flexDirection: "row", alignItems: "center", gap: space[2] },
  middle: { flex: 1, minWidth: 0, alignItems: "center" },
  shrink: { flexShrink: 1, minWidth: 0 },
  avatar: { width: HEADER_CONTROL, height: HEADER_CONTROL, borderRadius: HEADER_CONTROL / 2 },
  avatarPressed: { opacity: 0.7 },
  spaceLink: { flexDirection: "row", alignItems: "center", gap: 2 },
  scrim: { flex: 1, backgroundColor: "rgba(0,0,0,0.35)", justifyContent: "flex-end" },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: radii.card, borderTopRightRadius: radii.card, padding: space[4], paddingBottom: space[8], gap: space[3] },
  spaces: { gap: space[1] },
  spaceRow: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space[3], paddingHorizontal: space[3], borderRadius: radii.control },
  spaceRowSelected: { backgroundColor: colors.background },
  spaceName: { flex: 1 },
}));
