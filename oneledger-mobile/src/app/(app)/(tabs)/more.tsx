import { usePartnerPreview } from "@/features/partners/PartnerPreviewProvider";
import { GuideSuggestion } from "@/features/guides/GuideSuggestion";
import { GuideAnchor } from "@/features/guides/GuideAnchor";
import Feather from "@expo/vector-icons/Feather";
import * as Linking from "expo-linking";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useMoreFlagsState } from "@/features/more/flags-cache";
import { SkeletonMenu, Text, TextField } from "@/components/ds";
import { TrackingConsole } from "@/features/tracking/TrackingConsole";
import { InviteRow } from "@/features/referrals/InviteRow";
import { HELP_TITLE, INVITE_TITLE, visibleGroups, type MoreLink } from "@/features/more/groups";
import { MORE_ICONS } from "@/features/more/icons";
import { AppStyleSwitch } from "@/features/app-experience/AppStyleSwitch";
import { useMinimalMode } from "@/features/app-experience/MinimalTheme";
import { MenuGroup, MenuRow, MenuScreen, ProfileSummary, SignOutRow } from "@/features/settings/MenuUI";
import { config } from "@/lib/config";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { CONTACT_EMAIL } from "../../../../../web/shared/company";

export default function More() {
  const { colors } = useTheme();
  const styles = useStyles();
  const { mode: partnerMode } = usePartnerPreview();
  const minimal = useMinimalMode();
  const { flags, ready } = useMoreFlagsState();
  const [message, setMessage] = useState<string | null>(null);
  const { guideReset } = useLocalSearchParams<{ guideReset?: string }>();
  const [searchState, setSearchState] = useState({ reset: guideReset, value: "" });
  const search = searchState.reset === guideReset ? searchState.value : "";
  const setSearch = (value: string) => setSearchState({ reset: guideReset, value });
  const query = search.trim().toLocaleLowerCase();
  const matches = (text: string) => !query || text.toLocaleLowerCase().includes(query);
  const groups = visibleGroups(flags ?? null).map((group) => ({
    ...group, links: group.links.filter((link) => (link.route !== "/partner-offers" || partnerMode !== "off") && matches(`${link.label} ${link.hint}${link.route === "/referrals" ? " referral code reward free days" : ""}`)),
  })).filter((group) => group.links.length > 0);
  const tools = groups.filter((group) => group.title !== HELP_TITLE && group.title !== INVITE_TITLE);
  const invite = groups.find((group) => group.title === INVITE_TITLE)?.links[0];
  const help = groups.find((group) => group.title === HELP_TITLE)?.links ?? [];
  const showContact = matches(`contact us email help ${CONTACT_EMAIL}`);
  const showSettings = matches("settings appearance app style classic minimal theme dark light notifications alerts report schedule pay button app lock face id security password two-step privacy policy terms hide balances data export delete account plan billing device sync");
  const searchedTracking = !!query && "automatic recording tracking this phone iphone shortcuts setup".includes(query);
  async function open(url: string, problem: string) {
    setMessage(null);
    try { await Linking.openURL(url); } catch { setMessage(problem); }
  }
  const row = (link: MoreLink) => (
    <GuideAnchor key={link.route} enabled={link.route !== "/statements" || flags?.statements === true} id={ANCHORS[link.route] ?? `tool-${link.route}`}>
      <MenuRow role="link" icon={MORE_ICONS[link.route]} label={link.label} hint={link.showHint ? link.hint : undefined} external={link.web}
        onPress={() => { if (link.web) void open(`${config.apiBaseUrl}${link.route}`, "Couldn't open your browser. Please try again."); else router.push(link.route); }} />
    </GuideAnchor>
  );
  return (
    <MenuScreen title="More" root>
      <ProfileSummary onPress={() => router.push("/profile")} />
      {/* Classic / Minimal, near the top in both styles and through any search. */}
      <AppStyleSwitch />
      {/* Minimal keeps More quiet: the tracking invitation stays in Settings, and shows here only when searched for. */}
      {(!query && !minimal) || searchedTracking ? <TrackingConsole always={searchedTracking} /> : null}
      <TextField compact appearance="menu" label="Search tools" placeholder="Search tools" value={search} onChangeText={setSearch} autoCapitalize="none" autoCorrect={false} returnKeyType="search" leading={<Feather name="search" size={19} color={colors.textMuted} />} />
      {message ? <Text color="attention" accessibilityRole="alert">{message}</Text> : null}
      {showSettings ? <MenuGroup><GuideAnchor id="tool-/settings"><MenuRow role="link" icon="settings" label="Settings" onPress={() => router.push("/settings")} /></GuideAnchor></MenuGroup> : null}
      <GuideSuggestion id="documents" enabled={flags?.statements === true && !query} />
      {!ready ? <SkeletonMenu testID="more-skeleton" groups={[6, 2, 3, 2]} /> : null}
      {ready && invite ? <MenuGroup><GuideAnchor id="tool-/referrals"><InviteRow label={invite.label} hint={invite.hint} onPress={() => router.push(invite.route as "/referrals")} /></GuideAnchor></MenuGroup> : null}
      {ready ? tools.map((group) => <MenuGroup key={group.title} title={group.title}>{group.links.map(row)}</MenuGroup>) : null}
      {help.length || showContact ? <MenuGroup title={HELP_TITLE}>
        {help.map(row)}
        {showContact ? <MenuRow role="link" icon="mail" label="Contact us" hint={CONTACT_EMAIL} external onPress={() => void open(`mailto:${CONTACT_EMAIL}`, `No mail app is set up. Write to ${CONTACT_EMAIL}.`)} /> : null}
      </MenuGroup> : null}
      {ready && matches("sign out log out") ? <SignOutRow title={null} /> : null}
      {ready && !groups.length && !searchedTracking && !showContact && !showSettings ? <View style={styles.empty}><Feather name="search" size={32} color={colors.textMuted} /><Text variant="heading">No tools found</Text><Text color="textMuted">Try “wallet”, “report” or “settings”.</Text></View> : null}
    </MenuScreen>
  );
}
/** Guides point at these rows by their own names. */
const ANCHORS: Partial<Record<MoreLink["route"], string>> = { "/reports": "reports-entry", "/statements": "statements-entry", "/guides": "guides-entry" };
const useStyles = makeStyles((c) => StyleSheet.create({
  empty: { paddingVertical: 32, alignItems: "center", gap: 12 },
}));
