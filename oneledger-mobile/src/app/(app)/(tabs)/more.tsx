import { usePartnerPreview } from "@/features/partners/PartnerPreviewProvider";
import { GuideAnchor } from "@/features/guides/GuideAnchor";
import Feather from "@expo/vector-icons/Feather";
import * as Linking from "expo-linking";
import { router, useLocalSearchParams } from "expo-router";
import { Fragment, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useMoreFlagsState } from "@/features/more/flags-cache";
import { SkeletonMenu, Text, TextField } from "@/components/ds";
import { TrackingConsole } from "@/features/tracking/TrackingConsole";
import { InviteRow } from "@/features/referrals/InviteRow";
import { MorePromo } from "@/features/referrals/MorePromo";
import { HELP_GROUP, INVITE_GROUP, visibleGroups, type MoreLink } from "@/features/more/groups";
import { useNavigationChrome } from "@/components/shell/NavigationChromeContext";
import { MORE_ICONS } from "@/features/more/icons";
import { useMinimalMode } from "@/features/app-experience/MinimalTheme";
import { MenuGroup, MenuRow, MenuScreen, ProfileSummary, SignOutRow } from "@/features/settings/MenuUI";
import { config } from "@/lib/config";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { CONTACT_EMAIL } from "../../../../../web/shared/company";
import { useMessages } from "@/i18n/messages";

export default function More() {
  const { colors } = useTheme();
  const styles = useStyles();
  const { mode: partnerMode } = usePartnerPreview();
  const minimal = useMinimalMode();
  const { flags, ready } = useMoreFlagsState();
  const { utilities } = useNavigationChrome();
  // Redraws on a language change; visibleGroups reads the same catalog.
  useMessages();
  const [message, setMessage] = useState<string | null>(null);
  const t = useMessages().account;
  const { guideReset } = useLocalSearchParams<{ guideReset?: string }>();
  const [searchState, setSearchState] = useState({ reset: guideReset, value: "" });
  const search = searchState.reset === guideReset ? searchState.value : "";
  const setSearch = (value: string) => setSearchState({ reset: guideReset, value });
  const query = search.trim().toLocaleLowerCase();
  const matches = (text: string) => !query || text.toLocaleLowerCase().includes(query);
  const groups = visibleGroups(flags ?? null).map((group) => ({
    ...group, links: group.links.filter((link) => (link.route !== "/partner-offers" || partnerMode !== "off") && (link.route !== "/utilities" || utilities?.any !== false) && matches(`${link.label} ${link.hint}${link.route === "/referrals" ? t.more.searchReferral : ""}`)),
  })).filter((group) => group.links.length > 0);
  const tools = groups.filter((group) => group.key !== HELP_GROUP && group.key !== INVITE_GROUP);
  const invite = groups.find((group) => group.key === INVITE_GROUP)?.links[0];
  const help = groups.find((group) => group.key === HELP_GROUP)?.links ?? [];
  const showContact = matches(`${t.more.searchContact} ${CONTACT_EMAIL}`);
  const showSettings = matches(t.more.searchSettings);
  const searchedTracking = !!query && t.more.searchTracking.includes(query);
  async function open(url: string, problem: string) {
    setMessage(null);
    try { await Linking.openURL(url); } catch { setMessage(problem); }
  }
  const row = (link: MoreLink) => (
    <GuideAnchor key={link.route} enabled={link.route !== "/statements" || flags?.statements === true} id={ANCHORS[link.route] ?? `tool-${link.route}`}>
      <MenuRow role="link" icon={MORE_ICONS[link.route]} label={link.label} hint={link.showHint ? link.hint : undefined} external={link.web}
        onPress={() => { if (link.web) void open(`${config.apiBaseUrl}${link.route}`, t.menu.openBrowserFailed); else router.push(link.route); }} />
    </GuideAnchor>
  );
  return (
    <MenuScreen title={t.more.title} root>
      <ProfileSummary onPress={() => router.push("/profile")} />
      {/* Minimal keeps More quiet: the tracking invitation stays in Settings, and shows here only when searched for. */}
      {(!query && !minimal) || searchedTracking ? <TrackingConsole always={searchedTracking} /> : null}
      <TextField compact appearance="menu" label={t.more.search} placeholder={t.more.search} value={search} onChangeText={setSearch} autoCapitalize="none" autoCorrect={false} returnKeyType="search" leading={<Feather name="search" size={19} color={colors.textMuted} />} />
      {message ? <Text color="attention" accessibilityRole="alert">{message}</Text> : null}
      {showSettings ? <MenuGroup><GuideAnchor id="tool-/settings"><MenuRow role="link" icon="settings" label={t.more.settings} onPress={() => router.push("/settings")} /></GuideAnchor></MenuGroup> : null}
      {!ready ? <SkeletonMenu testID="more-skeleton" groups={[6, 2, 3, 2]} /> : null}
      {ready && invite ? <MenuGroup><GuideAnchor id="tool-/referrals"><InviteRow label={invite.label} hint={invite.hint} onPress={() => router.push(invite.route as "/referrals")} /></GuideAnchor></MenuGroup> : null}
      {/* A banner a little way down, after the first section: partner offers and OneLedger's own promotions. */}
      {ready ? tools.map((group, i) => <Fragment key={group.key}>
        <MenuGroup title={group.title}>{group.links.map(row)}</MenuGroup>
        {i === 0 && !query ? <MorePromo referrals={flags?.referrals === true} /> : null}
      </Fragment>) : null}
      {help.length || showContact ? <MenuGroup title={t.more.groups.help}>
        {help.map(row)}
        {showContact ? <MenuRow role="link" icon="mail" label={t.more.contactUs} hint={CONTACT_EMAIL} external onPress={() => void open(`mailto:${CONTACT_EMAIL}`, t.more.noMailApp(CONTACT_EMAIL))} /> : null}
      </MenuGroup> : null}
      {ready && matches(t.more.searchSignOut) ? <SignOutRow title={null} /> : null}
      {ready && !groups.length && !searchedTracking && !showContact && !showSettings ? <View style={styles.empty}><Feather name="search" size={32} color={colors.textMuted} /><Text variant="heading">{t.more.noTools}</Text><Text color="textMuted">{t.more.noToolsHint}</Text></View> : null}
    </MenuScreen>
  );
}
/** Guides point at these rows by their own names. */
const ANCHORS: Partial<Record<MoreLink["route"], string>> = { "/reports": "reports-entry", "/statements": "statements-entry", "/guides": "guides-entry" };
const useStyles = makeStyles((c) => StyleSheet.create({
  empty: { paddingVertical: 32, alignItems: "center", gap: 12 },
}));
