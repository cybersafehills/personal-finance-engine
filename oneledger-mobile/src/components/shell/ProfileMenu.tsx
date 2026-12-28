import { router } from "expo-router";
import { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { LanguageSwitch } from "@/features/profile/LanguageSwitch";
import { useProfile } from "@/features/profile/ProfileProvider";
import { MenuGroup, MenuRow, SignOutRow } from "@/features/settings/MenuUI";
import { LOCALE_NAMES } from "@/i18n/locales";
import { useMessages } from "@/i18n/messages";
import { useLocale } from "@/i18n/store";
import { useMotionReduced } from "@/motion/preferences";
import { makeStyles } from "@/theme/ThemeProvider";
import { space } from "@/theme/tokens";

import { HEADER_CONTROL } from "./HeaderButton";

/** The header's own row is centred at this width on wide screens; the menu follows it. */
const HEADER_MAX_WIDTH = 480;
const MENU_WIDTH = 300;

/** Hold your picture on Home: My Profile, Settings, language and Sign out, under the picture. */
export function ProfileMenu({ visible, onClose }: { visible: boolean; onClose(): void }) {
  const styles = useStyles();
  const t = useMessages();
  const reduced = useMotionReduced();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const top = insets.top + HEADER_CONTROL + space[4];
  const left = Math.max(0, (width - HEADER_MAX_WIDTH) / 2) + space[4];
  return (
    <Modal visible={visible} transparent animationType={reduced ? "none" : "fade"} onRequestClose={onClose}>
      <View style={styles.scrim} accessibilityViewIsModal onAccessibilityEscape={onClose}>
        {/* Behind the menu, never around it: iOS reads a button and everything inside it as one item. */}
        <Pressable accessibilityRole="button" accessibilityLabel={t.insights.shell.closeMenu} style={StyleSheet.absoluteFill} onPress={onClose} />
        <View testID="profile-menu" style={[styles.menu, { top, left, width: Math.min(MENU_WIDTH, width - space[4] * 2), maxHeight: height - top - insets.bottom - space[4] }]}>
          <ScrollView bounces={false} contentContainerStyle={styles.content}>
            <MenuGroup>
              <MenuRow role="link" icon="user" label={t.insights.shell.myProfile} onPress={() => { onClose(); router.push("/profile"); }} />
              <MenuRow role="link" icon="settings" label={t.account.settings.title} onPress={() => { onClose(); router.push("/settings"); }} />
              <LanguageItem onLeave={onClose} />
              {/* Its confirmation opens over this menu: iOS can drop one that opens while another is closing. */}
              <SignOutRow inGroup />
            </MenuGroup>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

/** Opens the two languages in place. Without a loaded profile there is nothing to save to, so it opens the full page. */
function LanguageItem({ onLeave, divider }: { onLeave(): void; /** Set by the group. */ divider?: boolean }) {
  const styles = useStyles();
  const t = useMessages();
  const locale = useLocale();
  const state = useProfile();
  const [open, setOpen] = useState(false);
  const profile = state?.profile;
  const expanded = open && !!profile;
  return (
    <>
      <MenuRow
        icon="globe"
        label={t.common.language}
        value={LOCALE_NAMES[locale]}
        valueBelow
        expanded={profile ? expanded : undefined}
        divider={divider && !expanded}
        onPress={() => {
          if (profile) { setOpen((now) => !now); return; }
          onLeave();
          router.push({ pathname: "/regional-preferences", params: { open: "locale" } });
        }}
      />
      {expanded && state ? <View style={[styles.languages, divider && styles.divider]}><LanguageSwitch profile={profile} refresh={state.refresh} /></View> : null}
    </>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  scrim: { flex: 1, backgroundColor: "rgba(0,0,0,0.35)" },
  menu: { position: "absolute", borderRadius: 28, backgroundColor: colors.surface, overflow: "hidden" },
  content: { flexGrow: 1 },
  languages: { paddingHorizontal: space[2], paddingBottom: space[3] },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.menuSeparator },
}));
