import { useMessages } from "@/i18n/messages";
import Feather from "@expo/vector-icons/Feather";
import { router } from "expo-router";
import { useCallback } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { Button, EmptyState, ListGroup, ListRow, MoneyAmount, Screen, Text } from "@/components/ds";
import { PressableScale } from "@/components/ds/PressableScale";
import { PayLauncher } from "@/components/shell/PayLauncher";
import { useNavigationChrome } from "@/components/shell/NavigationChromeContext";
import { useSession } from "@/features/auth/SessionProvider";
import { getPaymentActivity, paymentHint } from "@/features/pay/activity";
import { launchPayAction } from "@/features/pay/launch-action";
import { actionAvailableHere, LAUNCHER_ACTIONS } from "@/features/pay/launcher";
import { loadQuickContacts } from "@/features/pay/quick-contacts";
import { QuickRow } from "@/features/pay/QuickRow";
import { usePrivacy } from "@/features/privacy/PrivacyProvider";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { useQuery } from "@/hooks/useQuery";
import { formatDateTime } from "@/lib/kigali-time";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { CONTROL_HEIGHT, radii, space } from "@/theme/tokens";

import { useFavorites } from "./favorites";

const RECENT_ACTIVITY = 5;

/**
 * Express's start screen: Pay as a financial action center. Everything here is
 * the existing Pay feature, rearranged - the same launcher actions, the same
 * quick contacts (from the person's own payments and saved recipients), the same
 * payment activity with its honest status labels. One tap only ever opens a
 * screen to review; nothing is paid from here. Home and every other tab stay one
 * tap away in the dock, and going there never changes the saved experience.
 */
export function ExpressHome() {
  const styles = useStyles();
  const { colors } = useTheme();
  const { payConfig, configLoaded, assistedOn } = useNavigationChrome();
  const { activeId } = useActiveSpace();
  const { session } = useSession();
  const favorites = useFavorites();
  const { amountsHidden } = usePrivacy();
  const msg = useMessages();
  const t = msg.insights.express;

  const loadContacts = useCallback(async () => ({ spaceId: activeId, contacts: await loadQuickContacts() }), [activeId]);
  const contacts = useQuery(loadContacts, { refreshIntervalMs: 60000 });
  const loadActivity = useCallback(async () => ({ spaceId: activeId, rows: await getPaymentActivity(RECENT_ACTIVITY) }), [activeId]);
  const activity = useQuery(loadActivity, { refreshIntervalMs: 60000 });

  if (!payConfig) {
    return (
      <Screen edges={["left", "right"]}>
        {!configLoaded ? (
          <Text variant="label" color="textMuted" accessibilityRole="alert">
            {msg.common.loading}
          </Text>
        ) : (
          <EmptyState
            title={t.unavailableTitle}
            description={t.unavailableBody}
            action={<Button label={t.goHome} variant="secondary" onPress={() => router.navigate("/")} />}
          />
        )}
      </Screen>
    );
  }

  // Favourites are re-checked against the live list and config every time they are drawn.
  const favoriteActions = favorites
    .map((id) => LAUNCHER_ACTIONS.find((a) => a.id === id))
    .filter((a): a is (typeof LAUNCHER_ACTIONS)[number] => !!a && actionAvailableHere(a, payConfig));
  const people = contacts.data && contacts.data.spaceId === activeId ? contacts.data.contacts : [];
  const rows = activity.data && activity.data.spaceId === activeId ? activity.data.rows : null;

  return (
    <Screen edges={["left", "right"]}>
      {/* The tabs' shared top bar names the page. */}
      <Text color="textSecondary">{t.intro}</Text>

      <View style={styles.section}>
        <View style={styles.sectionHead}>
          <Text variant="heading" accessibilityRole="header">
            {t.favourites}
          </Text>
          {session ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.editFavourites}
              onPress={() => router.push("/express-favorites")}
              style={styles.headLink}
            >
              <Text variant="label" color="accent">
                {favoriteActions.length ? msg.common.edit : msg.common.add}
              </Text>
            </Pressable>
          ) : null}
        </View>
        {favoriteActions.length ? (
          <View style={styles.favRow}>
            {favoriteActions.map((action) => (
              <PressableScale
                key={action.id}
                accessibilityRole="button"
                accessibilityLabel={action.label}
                onPress={() => launchPayAction(action, payConfig)}
                style={(pressed) => [styles.fav, pressed && { borderColor: colors.accent }]}
              >
                <Feather name="star" size={14} color={colors.accent} />
                <Text variant="label" numberOfLines={2} style={styles.flex}>
                  {action.label}
                </Text>
              </PressableScale>
            ))}
          </View>
        ) : (
          <Text variant="caption" color="textMuted">
            {t.pin}
          </Text>
        )}
      </View>

      <PayLauncher config={payConfig} onClose={() => {}} embedded />

      {assistedOn ? (
        <View style={styles.section}>
          <Text variant="heading" accessibilityRole="header">
            {t.people}
          </Text>
          <QuickRow
            contacts={people}
            onSelect={(c) => router.push({ pathname: "/pay-new", params: { type: c.kind, contact: c.key } })}
            first={{
              label: t.newPerson,
              accessibilityLabel: t.newPersonA11y,
              onPress: () => router.push({ pathname: "/pay-new", params: { type: "pay_person" } }),
            }}
          />
          <Text variant="caption" color="textMuted">
            {t.tapNote}
          </Text>
        </View>
      ) : null}

      <ListGroup title={t.recent}>
        {rows === null ? (
          <ListRow label={activity.error ? t.recentFailed : msg.common.loading} onPress={activity.error ? activity.refresh : undefined} />
        ) : rows.length === 0 ? (
          <ListRow label={t.nonePayments} hint={t.nonePaymentsHint} />
        ) : (
          rows.map((p) => (
            <ListRow
              key={p.id}
              icon="send"
              label={p.recipient}
              hint={`${paymentHint(p)} · ${formatDateTime(p.createdAt)}`}
              value={p.currency === "RWF" ? <MoneyAmount amountRwf={p.amountMinor} unsigned size="sm" /> : (amountsHidden ? `${p.currency} ••••••` : `${p.currency} ${p.amountMinor}`)}
              a11yLabel={`${p.recipient}, ${paymentHint(p)}`}
              onPress={() => router.push({ pathname: "/pay/[id]", params: { id: p.id } })}
            />
          ))
        )}
        {rows && rows.length ? <ListRow role="link" icon="list" label={t.allActivity} onPress={() => router.push("/payment-activity")} /> : null}
      </ListGroup>

      <Text variant="caption" color="textMuted">
        {msg.insights.experience.handoff}
      </Text>

      <Button label={t.dashboard} variant="secondary" fullWidth onPress={() => router.navigate("/")} />
    </Screen>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    flex: { flex: 1 },
    section: { gap: space[2] },
    sectionHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    headLink: { minHeight: CONTROL_HEIGHT.sm, minWidth: 44, alignItems: "flex-end", justifyContent: "center" },
    favRow: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
    fav: {
      flexBasis: "48%",
      flexGrow: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: space[2],
      minHeight: 48,
      paddingHorizontal: space[3],
      borderRadius: radii.control,
      borderCurve: "continuous",
      borderWidth: 1,
      borderColor: colors.borderSubtle,
      backgroundColor: colors.surface,
    },
  }),
);
