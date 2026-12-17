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

import { APP_EXPERIENCE_COPY } from "../../../../web/shared/app-experience";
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

  const loadContacts = useCallback(async () => ({ spaceId: activeId, contacts: await loadQuickContacts() }), [activeId]);
  const contacts = useQuery(loadContacts, { refreshIntervalMs: 60000 });
  const loadActivity = useCallback(async () => ({ spaceId: activeId, rows: await getPaymentActivity(RECENT_ACTIVITY) }), [activeId]);
  const activity = useQuery(loadActivity, { refreshIntervalMs: 60000 });

  if (!payConfig) {
    return (
      <Screen edges={["left", "right"]}>
        {!configLoaded ? (
          <Text variant="label" color="textMuted" accessibilityRole="alert">
            Loading…
          </Text>
        ) : (
          <EmptyState
            title="Pay isn't available right now"
            description="Your dashboard and everything else work as usual."
            action={<Button label="Go to Home" variant="secondary" onPress={() => router.navigate("/")} />}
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
      <Text color="textSecondary">Prepare a payment or find a USSD code.</Text>

      <View style={styles.section}>
        <View style={styles.sectionHead}>
          <Text variant="heading" accessibilityRole="header">
            Favourites
          </Text>
          {session ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Edit favourite services"
              onPress={() => router.push("/express-favorites")}
              style={styles.headLink}
            >
              <Text variant="label" color="accent">
                {favoriteActions.length ? "Edit" : "Add"}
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
            Pin up to four services you use most, so they are first here.
          </Text>
        )}
      </View>

      <PayLauncher config={payConfig} onClose={() => {}} embedded />

      {assistedOn ? (
        <View style={styles.section}>
          <Text variant="heading" accessibilityRole="header">
            People you pay
          </Text>
          <QuickRow
            contacts={people}
            onSelect={(c) => router.push({ pathname: "/pay-new", params: { type: c.kind, contact: c.key } })}
            first={{
              label: "New",
              accessibilityLabel: "Pay someone new",
              onPress: () => router.push({ pathname: "/pay-new", params: { type: "pay_person" } }),
            }}
          />
          <Text variant="caption" color="textMuted">
            Tapping a person opens the payment form with them filled in. You choose the amount and confirm.
          </Text>
        </View>
      ) : null}

      <ListGroup title="Recent payments">
        {rows === null ? (
          <ListRow label={activity.error ? "Couldn't load recent payments" : "Loading…"} onPress={activity.error ? activity.refresh : undefined} />
        ) : rows.length === 0 ? (
          <ListRow label="No payments yet" hint="Payments you prepare from Pay show up here." />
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
        {rows && rows.length ? <ListRow role="link" icon="list" label="All payment activity" onPress={() => router.push("/payment-activity")} /> : null}
      </ListGroup>

      <Text variant="caption" color="textMuted">
        {APP_EXPERIENCE_COPY.handoff}
      </Text>

      <Button label="Go to your dashboard" variant="secondary" fullWidth onPress={() => router.navigate("/")} />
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
