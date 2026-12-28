import { GuideAnchor } from "@/features/guides/GuideAnchor";
import { AccountAvatar } from "@/features/profile/Avatar";
import { useProfile } from "@/features/profile/ProfileProvider";
import Feather from "@expo/vector-icons/Feather";
import { Stack } from "expo-router";
import { useState, type ComponentProps, type ReactNode } from "react";
import { Modal, Pressable, StyleSheet, View } from "react-native";

import { Button, ListGroup, ListRow, Screen, Text } from "@/components/ds";
import { useSession } from "@/features/auth/SessionProvider";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { fonts } from "@/theme/typography";
import { withAlpha } from "@/theme/alpha";
import { useMessages } from "@/i18n/messages";

export const MenuGroup = (props: ComponentProps<typeof ListGroup>) => <ListGroup {...props} variant="menu" />;
export const MenuRow = (props: ComponentProps<typeof ListRow>) => <ListRow {...props} variant="menu" />;

/** Native back navigation above a readable title. `root` is the More tab, whose name is in the tab bar's header. */
/** `anchor` names the page for guides; it defaults to the title, so pass the English one where the title is translated. */
export function MenuScreen({ title, anchor, subtitle, root = false, action, footer, children }: {
  title: string; anchor?: string; subtitle?: string; root?: boolean; action?: ReactNode; footer?: ReactNode; children: ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <Screen backgroundColor={colors.menuCanvas} edges={root ? ["left", "right"] : ["left", "right", "bottom"]} contentStyle={layout.content} footer={footer}>
      {root ? null : <>
      <Stack.Screen options={{ title, headerTitle: "", headerStyle: { backgroundColor: colors.menuCanvas } }} />
      <GuideAnchor id={`page-${(anchor ?? title).toLowerCase().replace(/[^a-z0-9]+/g,"-")}`}><View style={layout.heading}>
        <Text variant="display" color="menuText" accessibilityRole="header" style={layout.headingText}>{title}</Text>
        {action}
      </View></GuideAnchor>
      </>}
      {subtitle ? <Text color="menuMuted" style={layout.subtitle}>{subtitle}</Text> : null}
      {children}
    </Screen>
  );
}

export function ProfileSummary({ onPress, external = false, subtitle = "space" }: { onPress(): void; external?: boolean; subtitle?: "space" | "email" }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { session } = useSession();
  const { active } = useActiveSpace();
  const profileState = useProfile();
  const t = useMessages().account.menu;
  const meta = session?.user.user_metadata;
  const named = profileState?.profile?.name ?? meta?.full_name ?? meta?.display_name ?? meta?.name;
  const name = typeof named === "string" && named.trim() ? named.trim() : session?.user.email ?? t.yourAccount;
  const email = session?.user.email;
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={t.yourProfile} accessibilityHint={external ? t.profileHintExternal : t.profileHint} onPress={onPress} style={({ pressed }) => [styles.profile, pressed && styles.pressed]}>
      <AccountAvatar fallbackName={name} size={56}/>
      <View style={layout.grow}>
        <Text variant="heading" color="menuText" numberOfLines={1} ellipsizeMode="middle" style={styles.profileName}>{subtitle === "email" && name === email ? t.yourProfile : name}</Text>
        <Text variant="label" color="menuMuted" numberOfLines={1} style={styles.profileSubtitle}>{subtitle === "email" ? email ?? t.manageAccount : active?.name ?? t.personalSpace}</Text>
      </View>
      <Feather name={external ? "external-link" : "chevron-right"} size={20} color={colors.menuMuted} />
    </Pressable>
  );
}

/** Delete account asks twice: this red check first, then a second one on the deletion page. */
export function DeleteAccountRow({ onConfirm }: { onConfirm(): void }) {
  const styles = useStyles();
  const t = useMessages().account.menu;
  const [visible, setVisible] = useState(false);
  return <>
    <MenuGroup><MenuRow icon="trash-2" label={t.deleteAccount} destructive onPress={() => setVisible(true)} /></MenuGroup>
    <Modal visible={visible} transparent animationType="fade" onRequestClose={() => setVisible(false)}>
      <View style={styles.scrim}>
        <View accessibilityViewIsModal style={[styles.dialog, styles.danger]}>
          <Text variant="title" color="danger" accessibilityRole="header">{t.deleteTitle}</Text>
          <Text color="textSecondary">{t.deleteBody}</Text>
          <Button label={t.deleteContinue} variant="destructive" fullWidth onPress={() => { setVisible(false); onConfirm(); }} />
          <Button label={t.keepAccount} variant="secondary" fullWidth onPress={() => setVisible(false)} />
        </View>
      </View>
    </Modal>
  </>;
}

/** The same confirmation works on native and in the web preview. */
export function SignOutRow({ title: titleProp, inGroup = false }: { title?: string | null; /** Already inside a MenuGroup: only the row. */ inGroup?: boolean } = {}) {
  const { signOut } = useSession();
  const t = useMessages().account.menu;
  const title = titleProp === undefined ? t.account : titleProp;
  const styles = useStyles();
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function confirm() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try { await signOut(); setVisible(false); }
    catch { setError(t.signOutFailed); }
    finally { setBusy(false); }
  }
  const row = <MenuRow icon="log-out" label={t.signOut} onPress={() => { setError(null); setVisible(true); }} />;
  return <>
    {inGroup ? row : <MenuGroup title={title ?? undefined}>{row}</MenuGroup>}
    <Modal visible={visible} transparent animationType="fade" onRequestClose={() => { if (!busy) setVisible(false); }}>
      <View style={styles.scrim}>
        <View accessibilityViewIsModal style={styles.dialog}>
          <Text variant="title" accessibilityRole="header">{t.signOutTitle}</Text>
          <Text color="textSecondary">{t.signOutBody}</Text>
          {error ? <Text color="attention" accessibilityRole="alert">{error}</Text> : null}
          <Button label={t.signOutConfirm} fullWidth loading={busy} onPress={() => void confirm()} />
          <Button label={t.cancel} variant="secondary" fullWidth disabled={busy} onPress={() => setVisible(false)} />
        </View>
      </View>
    </Modal>
  </>;
}

const layout = StyleSheet.create({
  content: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 28, gap: 16 },
  heading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 44 },
  headingText: { flex: 1, fontSize: 34, lineHeight: 42, letterSpacing: -1, fontFamily: fonts.semibold },
  grow: { flex: 1, gap: 3 },
  subtitle: { fontSize: 15, lineHeight: 22 },
});
const useStyles = makeStyles((c) => StyleSheet.create({
  profile: { flexDirection: "row", alignItems: "center", gap: 16, padding: 18, borderRadius: 28, backgroundColor: c.surface, minHeight: 94, boxShadow: `0 7px 22px ${withAlpha(c.creativeShadow, 0.035)}` },
  profileName: { fontFamily: fonts.semibold, fontSize: 18, lineHeight: 25 },
  profileSubtitle: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 21 },
  avatar: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: c.accentBg },
  pressed: { backgroundColor: c.accentBg },
  scrim: { flex: 1, justifyContent: "center", backgroundColor: "rgba(0,0,0,0.4)", padding: 24 },
  dialog: { width: "100%", maxWidth: 420, alignSelf: "center", padding: 24, borderRadius: 20, backgroundColor: c.surface, gap: 16 },
  danger: { borderWidth: 2, borderColor: c.danger },
}));
