import Feather from "@expo/vector-icons/Feather";
import { router } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, View } from "react-native";

import { Button, EmptyState, ListGroup, ListRow, MoneyAmount, Screen, Text, TextField } from "@/components/ds";
import { PressableScale } from "@/components/ds/PressableScale";
import { PayLauncher } from "@/components/shell/PayLauncher";
import { useNavigationChrome } from "@/components/shell/NavigationChromeContext";
import { getPaymentActivity, paymentHint, type PaymentRow } from "@/features/pay/activity";
import { launchPayAction } from "@/features/pay/launch-action";
import { actionAvailableHere, LAUNCHER_ACTIONS, type LauncherAction } from "@/features/pay/launcher";
import { loadQuickContacts, type QuickContact } from "@/features/pay/quick-contacts";
import { usePrivacy } from "@/features/privacy/PrivacyProvider";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { useQuery } from "@/hooks/useQuery";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { fonts } from "@/theme/typography";

import { APP_EXPERIENCE_COPY } from "../../../../web/shared/app-experience";
import { useFavorites } from "./favorites";

type IconName = React.ComponentProps<typeof Feather>["name"];

const RECENT_PEOPLE = 5;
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
const TILE_LABELS: Partial<Record<LauncherAction["id"], string>> = {
  pay_merchant: "Merchant",
  buy_airtime: "Airtime",
  buy_electricity: "Electricity",
  government: "Government",
  ekash: "eKash",
};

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
 * Scan to pay, recent people, a few more ways to pay, and what is still in progress.
 * Tapping a person opens the keypad Pay screen with them filled in, on the amount:
 * type it and Pay. That screen's own checks and hand-off are unchanged, and nothing
 * is paid from here.
 */
export function MinimalPay() {
  const styles = useStyles();
  const { colors } = useTheme();
  const { payConfig, configLoaded, assistedOn, requestsOn } = useNavigationChrome();
  const { activeId } = useActiveSpace();
  const favorites = useFavorites();
  const { amountsHidden } = usePrivacy();
  const [query, setQuery] = useState("");

  const loadContacts = useCallback(async () => ({ spaceId: activeId, contacts: await loadQuickContacts() }), [activeId]);
  const contacts = useQuery(loadContacts, { refreshIntervalMs: 60000 });
  const loadActivity = useCallback(async () => ({ spaceId: activeId, rows: await getPaymentActivity(10) }), [activeId]);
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

  const people = contacts.data && contacts.data.spaceId === activeId ? contacts.data.contacts : [];
  const recent = people.filter((p) => !p.isCode).slice(0, RECENT_PEOPLE);
  const rows = activity.data && activity.data.spaceId === activeId ? activity.data.rows : null;
  const pending = (rows ?? []).filter((r) => PENDING_STATES.has(r.state));
  const tiles = payTiles(favorites, (a) => actionAvailableHere(a, payConfig));
  const scanOn = Boolean(payConfig.scanToPay);
  const found = assistedOn ? matchPeople(people, query) : [];
  const typed = assistedOn ? typedReceiver(query) : null;

  const payPerson = (c: QuickContact) => router.push({ pathname: "/pay-new", params: { type: c.kind, contact: c.key } });
  const openPending = (p: PaymentRow) => router.push({ pathname: "/pay/[id]", params: { id: p.id } });

  return (
    <Screen edges={["left", "right"]}>
      {assistedOn ? (
        <TextField
          compact
          label="Search"
          placeholder="Name, number or merchant code"
          value={query}
          onChangeText={setQuery}
          autoCorrect={false}
          returnKeyType="search"
          leading={<Feather name="search" size={19} color={colors.textMuted} />}
        />
      ) : null}

      {query.trim() ? (
        <ListGroup>
          {found.map((c) => (
            <ListRow key={c.key} label={c.name} hint={c.number} a11yLabel={`Pay ${c.name}`} onPress={() => payPerson(c)} />
          ))}
          {typed ? (
            <ListRow
              icon={typed.type === "pay_person" ? "phone" : "shopping-bag"}
              label={typed.type === "pay_person" ? `Pay ${typed.to}` : `Pay merchant ${typed.to}`}
              onPress={() => router.push({ pathname: "/pay-new", params: { type: typed.type, to: typed.to } })}
            />
          ) : null}
          {!found.length && !typed ? <ListRow label="No one found" hint="Type a phone number or a merchant code to pay it." /> : null}
        </ListGroup>
      ) : (
        <>
          <View style={styles.actions}>
            <BigButton
              primary
              icon={scanOn ? "maximize" : "hash"}
              label={scanOn ? "Scan to pay" : "Merchant code"}
              onPress={() => (scanOn ? router.push("/scan") : router.push({ pathname: "/pay-new", params: { type: "pay_merchant" } }))}
            />
            {requestsOn ? <BigButton icon="arrow-down-left" label="Request" onPress={() => router.push("/request-new")} /> : null}
          </View>

          {assistedOn ? (
            <View style={styles.section}>
              <View style={styles.sectionHead}>
                <Text variant="heading" accessibilityRole="header">Recent</Text>
                <PressableScale accessibilityRole="button" accessibilityLabel="Pay someone new" onPress={() => router.push({ pathname: "/pay-new", params: { type: "pay_person" } })} style={styles.headLink}>
                  <Text variant="label" color="textMuted">New</Text>
                </PressableScale>
              </View>
              {recent.length ? (
                <View style={styles.people}>
                  {recent.map((c) => (
                    <PressableScale key={c.key} accessibilityRole="button" accessibilityLabel={`Pay ${c.name}`} onPress={() => payPerson(c)} style={styles.person}>
                      <View style={styles.avatar}>
                        <Text style={styles.avatarText}>{initials(c.name)}</Text>
                      </View>
                      <Text variant="caption" color="textSecondary" numberOfLines={1}>{c.name.split(/\s+/)[0]}</Text>
                    </PressableScale>
                  ))}
                </View>
              ) : (
                <Text variant="caption" color="textMuted">People you pay show up here, so the next payment is one tap.</Text>
              )}
            </View>
          ) : null}

          {assistedOn && tiles.length ? (
            <View style={styles.section}>
              <Text variant="heading" accessibilityRole="header">More ways to pay</Text>
              <View style={styles.tiles}>
                {tiles.map((a) => (
                  <PressableScale key={a.id} accessibilityRole="button" accessibilityLabel={a.label} onPress={() => launchPayAction(a, payConfig)} style={styles.tileWrap}>
                    <View style={styles.tile}>
                      <Feather name={TILE_ICONS[a.id] ?? "circle"} size={22} color={colors.textPrimary} />
                    </View>
                    <Text variant="caption" color="textSecondary" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{TILE_LABELS[a.id] ?? a.label}</Text>
                  </PressableScale>
                ))}
              </View>
            </View>
          ) : null}

          {/* Without the keypad Pay screen, the full launcher is the way to every service. */}
          {!assistedOn ? <PayLauncher config={payConfig} onClose={() => {}} embedded /> : null}

          {pending.length ? (
            <ListGroup title="In progress">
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

          <Text variant="caption" color="textMuted">{APP_EXPERIENCE_COPY.handoff}</Text>
        </>
      )}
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
    section: { gap: 12 },
    sectionHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    headLink: { minHeight: 44, minWidth: 44, alignItems: "flex-end", justifyContent: "center" },
    people: { flexDirection: "row", justifyContent: "space-between" },
    person: { width: 60, alignItems: "center", gap: 6 },
    avatar: { width: 52, height: 52, borderRadius: 26, backgroundColor: colors.accentBg, alignItems: "center", justifyContent: "center" },
    avatarText: { fontFamily: fonts.semibold, fontSize: 17, color: colors.accent },
    tiles: { flexDirection: "row", gap: 4 },
    tileWrap: { flex: 1, alignItems: "center", gap: 6 },
    tile: { width: 56, height: 56, borderRadius: 18, borderCurve: "continuous", backgroundColor: softFill(colors), alignItems: "center", justifyContent: "center" },
  }),
);
