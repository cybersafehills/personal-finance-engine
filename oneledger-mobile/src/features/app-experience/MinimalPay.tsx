import Feather from "@expo/vector-icons/Feather";
import { router } from "expo-router";
import { useCallback } from "react";
import { StyleSheet, View } from "react-native";

import { Button, EmptyState, ListGroup, ListRow, MoneyAmount, Screen, SkeletonRows, Text } from "@/components/ds";
import { PressableScale } from "@/components/ds/PressableScale";
import { PayLauncher } from "@/components/shell/PayLauncher";
import { useNavigationChrome } from "@/components/shell/NavigationChromeContext";
import { getPaymentActivity, paymentHint, type PaymentRow } from "@/features/pay/activity";
import { launchPayAction } from "@/features/pay/launch-action";
import { actionAvailableHere, LAUNCHER_ACTIONS, type LauncherAction } from "@/features/pay/launcher";
import { FoldFigure } from "@/components/brand/FoldFigure";
import { RecordingCard } from "@/features/guides/tutorial/RecordingCard";
import { useRecordingTutorial } from "@/features/guides/tutorial/useRecordingTutorial";
import { HomeLink, HomeSection } from "@/features/home/HomeCards";
import { PaymentUpdateCard } from "@/features/pay/PaymentUpdateCard";
import { PhoneAlertsCard } from "@/features/push/PhoneAlertsCard";
import { PartnerHomePlacement } from "@/features/partners/PartnerOfferCard";
import { loadQuickContacts, type QuickContact } from "@/features/pay/quick-contacts";
import { MessageCheckRows } from "@/features/message-checks/MessageCheckRows";
import { usePrivacy } from "@/features/privacy/PrivacyProvider";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { getTransactions } from "@/features/transactions/queries";
import { TransactionItem } from "@/features/transactions/TransactionItem";
import { useSenderSlots } from "@/features/transfer-photos/useSenderSlots";
import { useQuery } from "@/hooks/useQuery";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { fonts } from "@/theme/typography";
import { space } from "@/theme/tokens";
import { useMessages } from "@/i18n/messages";

import { useFavorites } from "./favorites";

type IconName = React.ComponentProps<typeof Feather>["name"];

const RECENT_PEOPLE = 5;
const RECENT_TRANSACTIONS = 3;
const TILE_COUNT = 4;
/** Payments still waiting on the provider: the "In progress" cards. */
export const PENDING_STATES = new Set(["initiated", "awaiting_verification", "processing"]);

const TILE_ICONS: Partial<Record<LauncherAction["id"], IconName>> = {
  pay_merchant: "shopping-bag",
  buy_airtime: "smartphone",
  buy_electricity: "zap",
  government: "file-text",
  ekash: "repeat",
};
/** Short tile names (from the catalog); eKash is a product name and stays as is. */
type TileLabels = Partial<Record<LauncherAction["id"], string>>;

/** Up to four "more ways to pay": the person's favourites first, then the rest, only what works here. */
export function payTiles(favorites: readonly string[], available: (a: LauncherAction) => boolean): LauncherAction[] {
  const others = LAUNCHER_ACTIONS.filter((a) => a.id !== "pay_person");
  const ordered = [
    ...favorites.map((id) => others.find((a) => a.id === id)).filter((a): a is LauncherAction => !!a),
    ...others.filter((a) => !favorites.includes(a.id)),
  ];
  return ordered.filter(available).slice(0, TILE_COUNT);
}

/** People whose name or number contains what was typed (digits compared without spaces). */
export function matchPeople(people: readonly QuickContact[], query: string): QuickContact[] {
  const q = query.trim().toLocaleLowerCase();
  if (!q) return [];
  const digits = q.replace(/\s/g, "");
  return people.filter((p) => !p.isCode && (p.name.toLocaleLowerCase().includes(q) || (/^\d+$/.test(digits) && p.number.replace(/\s/g, "").includes(digits))));
}

/** A typed number that matches nobody: a phone number is paid as a person, anything shorter as a merchant code. */
export function typedReceiver(query: string): { type: "pay_person" | "pay_merchant"; to: string } | null {
  const digits = query.replace(/[\s-]/g, "");
  if (!/^\+?\d{4,13}$/.test(digits)) return null;
  return { type: digits.replace(/^\+/, "").length >= 10 ? "pay_person" : "pay_merchant", to: digits };
}

const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toLocaleUpperCase()).join("") || "?";

/**
 * Minimal mode's start screen (docs/app-experiences/09_MINIMAL_MODE.md §3.2): search,
 * Scan to pay, recent people, a few more ways to pay, recent transactions, and what is still
 * in progress.
 * Tapping a person opens the keypad Pay screen with them filled in, on the amount:
 * type it and Pay. That screen's own checks and hand-off are unchanged, and nothing
 * is paid from here.
 */
export function MinimalPay() {
  const styles = useStyles();
  const { colors } = useTheme();
  const { payConfig, configLoaded, assistedOn, utilities } = useNavigationChrome();
  const { activeId } = useActiveSpace();
  const recording = useRecordingTutorial();
  const favorites = useFavorites();
  const { amountsHidden } = usePrivacy();
  const msg = useMessages();
  const t = msg.insights.appStyle.pay;
  const home = msg.activity.home;
  const TILE_LABELS: TileLabels = { ...t.tiles, ekash: "eKash" };

  const loadContacts = useCallback(async () => ({ spaceId: activeId, contacts: await loadQuickContacts() }), [activeId]);
  const contacts = useQuery(loadContacts, { refreshIntervalMs: 60000 });
  const loadActivity = useCallback(async () => ({ spaceId: activeId, rows: await getPaymentActivity(10) }), [activeId]);
  const activity = useQuery(loadActivity, { refreshIntervalMs: 60000 });
  // The same saved list Classic Home keeps, so switching styles shows it at once.
  const loadRecent = useCallback(async () => ({ recent: await getTransactions({ limit: RECENT_TRANSACTIONS, workspaceId: activeId }) }), [activeId]);
  const recentQuery = useQuery(loadRecent, { refreshIntervalMs: 60000, cacheKey: "home:recent" });
  // useQuery keys what it keeps by Space, so these are never another Space's rows.
  const transactions = (recentQuery.data?.recent ?? []).slice(0, RECENT_TRANSACTIONS);
  const senders = useSenderSlots(transactions, recentQuery.data);

  if (!payConfig) {
    return (
      <Screen edges={["left", "right"]}>
        <RecordingCard tutorial={recording} gutter={space[4]} top={space[3]} />
        {!configLoaded ? (
          <Text variant="label" color="textMuted" accessibilityRole="alert">
            {msg.common.loading}
          </Text>
        ) : (
          <EmptyState
            title={msg.insights.express.unavailableTitle}
            description={msg.insights.express.unavailableBody}
            action={<Button label={msg.insights.express.goHome} variant="secondary" onPress={() => router.navigate("/")} />}
          />
        )}
      </Screen>
    );
  }

  const people = contacts.data && contacts.data.spaceId === activeId ? contacts.data.contacts : [];
  const recent = people.filter((p) => !p.isCode).slice(0, RECENT_PEOPLE);
  const rows = activity.data && activity.data.spaceId === activeId ? activity.data.rows : null;
  const pending = (rows ?? []).filter((r) => PENDING_STATES.has(r.state));
  const tiles = payTiles(favorites, (a) => actionAvailableHere(a, payConfig, utilities));
  const scanOn = Boolean(payConfig.scanToPay);

  const payPerson = (c: QuickContact) => router.push({ pathname: "/pay-new", params: { type: c.kind, contact: c.key } });
  const openPending = (p: PaymentRow) => router.push({ pathname: "/pay/[id]", params: { id: p.id } });

  return (
    <Screen edges={["left", "right"]}>
      <RecordingCard tutorial={recording} gutter={space[4]} top={space[3]} />
      {/* No search or Scan here: the orange Pay button opens both, one tap away. Home is for paying again.
          Sections stand apart with room between them: Minimal is about space, not density. */}
      <View style={styles.page}>
          <PaymentUpdateCard />
          {!recording.first ? <PhoneAlertsCard /> : null}
          {/* Request money lives under More (Payments); Home is for paying. */}
          {!assistedOn ? (
            <View style={styles.actions}>
              <BigButton
                primary
                icon={scanOn ? "maximize" : "hash"}
                label={scanOn ? t.scan : t.merchantCode}
                onPress={() => (scanOn ? router.push("/scan") : router.push({ pathname: "/pay-new", params: { type: "pay_merchant" } }))}
              />
            </View>
          ) : null}

          {assistedOn ? (
            <View style={styles.section}>
              <Text variant="heading" accessibilityRole="header">{t.recent}</Text>
              <View style={styles.people}>
                {/* First in the row: someone new. */}
                <PressableScale accessibilityRole="button" accessibilityLabel={t.paySomeoneNew} onPress={() => router.push({ pathname: "/pay-new", params: { type: "pay_person" } })} style={styles.person}>
                  <View style={[styles.avatar, styles.addAvatar]}>
                    <Feather name="plus" size={26} color={colors.textPrimary} />
                  </View>
                  <Text variant="caption" color="textSecondary" numberOfLines={1}>{t.newPerson}</Text>
                </PressableScale>
                {recent.slice(0, RECENT_PEOPLE - 1).map((c) => (
                    <PressableScale key={c.key} accessibilityRole="button" accessibilityLabel={t.payPerson(c.name)} onPress={() => payPerson(c)} style={styles.person}>
                      <View style={styles.avatar}>
                        <Text style={styles.avatarText}>{initials(c.name)}</Text>
                      </View>
                      <Text variant="caption" color="textSecondary" numberOfLines={1}>{c.name.split(/\s+/)[0]}</Text>
                    </PressableScale>
                ))}
              </View>
              {!recent.length ? <Text variant="caption" color="textMuted">{t.recentEmpty}</Text> : null}
            </View>
          ) : null}

          {assistedOn && tiles.length ? (
            <View style={styles.section}>
              <Text variant="heading" accessibilityRole="header">{t.moreWays}</Text>
              <View style={styles.tiles}>
                {tiles.map((a) => (
                  <PressableScale key={a.id} accessibilityRole="button" accessibilityLabel={a.label} onPress={() => launchPayAction(a, payConfig)} style={styles.tileWrap}>
                    <View style={styles.tile}>
                      <Feather name={TILE_ICONS[a.id] ?? "circle"} size={24} color={colors.textPrimary} />
                    </View>
                    <Text variant="caption" color="textSecondary" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{TILE_LABELS[a.id] ?? a.label}</Text>
                  </PressableScale>
                ))}
              </View>
            </View>
          ) : null}

          {/* The Home partner spot: after the ways to pay, full width as in Classic. */}
          <PartnerHomePlacement ready={!contacts.loading && !activity.loading && !recentQuery.loading} blockedBy={contacts.loading || activity.loading || recentQuery.loading ? home.stillLoading : null} />

          {/* Without the keypad Pay screen, the full launcher is the way to every service. */}
          {!assistedOn ? <PayLauncher config={payConfig} onClose={() => {}} embedded /> : null}

          <HomeSection
            guideId="home-recent"
            title={home.recentTitle}
            plain
            action={<HomeLink label={home.viewAll} onPress={() => router.navigate({ pathname: "/transactions", params: { focusSearch: "", category: "", accountId: "", walletName: "", period: "all", reset: String(Date.now()) } })} />}
          >
            <MessageCheckRows />
            {activeId && recentQuery.error ? (
              <View style={{ gap: 8 }}>
                <Text color="attention">{home.recentFailed}</Text>
                <Button label={msg.common.tryAgain} variant="secondary" onPress={recentQuery.refresh} />
              </View>
            ) : null}
            {!activeId || recentQuery.loading ? (
              <SkeletonRows testID="home-recent-skeleton" count={RECENT_TRANSACTIONS} label={home.loadingTransactions} />
            ) : !transactions.length && !recentQuery.error ? (
              <EmptyState illustration={<FoldFigure pose="seated" height={72} />} title={home.noTransactions} description={home.noTransactionsDetail} />
            ) : (
              <View>{transactions.map((row) => <TransactionItem key={row.id} transaction={row} showDate compact sender={senders.get(row.id)} />)}</View>
            )}
          </HomeSection>

          {pending.length ? (
            <ListGroup title={t.inProgress}>
              {pending.map((p) => (
                <ListRow
                  key={p.id}
                  icon="clock"
                  label={p.recipient}
                  hint={paymentHint(p)}
                  value={p.currency === "RWF" ? <MoneyAmount amountRwf={p.amountMinor} unsigned size="sm" /> : amountsHidden ? `${p.currency} ••••••` : `${p.currency} ${p.amountMinor}`}
                  a11yLabel={`${p.recipient}, ${paymentHint(p)}`}
                  onPress={() => openPending(p)}
                />
              ))}
            </ListGroup>
          ) : null}


          {/* No handoff paragraph here: the confirm page says it where it matters, next to the dialer. */}
      </View>
    </Screen>
  );
}

function BigButton({ label, icon, primary = false, onPress }: { label: string; icon: IconName; primary?: boolean; onPress(): void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const ink = primary ? colors.onSolid : colors.textPrimary;
  return (
    <PressableScale accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={[styles.big, primary ? styles.bigPrimary : styles.bigSoft]}>
      <Feather name={icon} size={20} color={ink} />
      <Text style={[styles.bigLabel, { color: ink }]}>{label}</Text>
    </PressableScale>
  );
}

/** A quiet fill that stands off the page in both schemes (in dark the menu canvas is the page itself). */
const softFill = (c: { background: string; menuCanvas: string; surface: string; navSelectedBg: string }) =>
  c.menuCanvas !== c.background ? c.menuCanvas : c.navSelectedBg;

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    actions: { flexDirection: "row", gap: 10 },
    big: { flex: 1, height: 56, borderRadius: 16, borderCurve: "continuous", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
    bigPrimary: { backgroundColor: colors.accentSolid },
    bigSoft: { backgroundColor: softFill(colors) },
    bigLabel: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 20 },
    page: { gap: 40, paddingTop: 12 },
    section: { gap: 18 },
    people: { flexDirection: "row", justifyContent: "space-between" },
    person: { width: 64, alignItems: "center", gap: 8 },
    avatar: { width: 60, height: 60, borderRadius: 30, backgroundColor: colors.accentBg, alignItems: "center", justifyContent: "center" },
    addAvatar: { backgroundColor: "transparent", borderWidth: 1.5, borderStyle: "dashed", borderColor: colors.textMuted },
    avatarText: { fontFamily: fonts.semibold, fontSize: 19, color: colors.accent },
    tiles: { flexDirection: "row", gap: 4 },
    tileWrap: { flex: 1, alignItems: "center", gap: 8 },
    tile: { width: 64, height: 64, borderRadius: 20, borderCurve: "continuous", backgroundColor: softFill(colors), alignItems: "center", justifyContent: "center" },
  }),
);
