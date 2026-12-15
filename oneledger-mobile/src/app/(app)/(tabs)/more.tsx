import { usePartnerPreview } from "@/features/partners/PartnerPreviewProvider";
import { ThemeCycleButton } from "@/features/settings/ThemeCycleButton";
import { GuideSuggestion } from "@/features/guides/GuideSuggestion";
import { GuideAnchor } from "@/features/guides/GuideAnchor";
import Feather from "@expo/vector-icons/Feather";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { NotificationButton } from "@/components/shell/NotificationButton";
import { useMoreFlagsState } from "@/features/more/flags-cache";
import { SkeletonMenu, Text, TextField } from "@/components/ds";
import { TrackingConsole } from "@/features/tracking/TrackingConsole";
import { visibleGroups } from "@/features/more/groups";
import { MORE_ICONS } from "@/features/more/icons";
import { getUnreadNotificationCount } from "@/features/notifications/queries";
import { MenuGroup, MenuRow, MenuScreen, ProfileSummary, SignOutRow } from "@/features/settings/MenuUI";
import { useQuery } from "@/hooks/useQuery";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";

export default function More() {
  const { colors } = useTheme();
  const styles = useStyles();
  const { mode: partnerMode } = usePartnerPreview();
  const { flags, ready } = useMoreFlagsState();
  const { data: unread } = useQuery(getUnreadNotificationCount);
  const { guideReset } = useLocalSearchParams<{ guideReset?: string }>();
  const [searchState, setSearchState] = useState({ reset: guideReset, value: "" });
  const search = searchState.reset === guideReset ? searchState.value : "";
  const setSearch = (value: string) => setSearchState({ reset: guideReset, value });
  const query = search.trim().toLocaleLowerCase();
  const groups = visibleGroups(flags ?? null).map((group) => ({
    ...group, links: group.links.filter((link) => !query || `${link.label} ${link.hint}`.toLocaleLowerCase().includes(query)),
  })).filter((group) => group.links.length > 0);
  const showGuides = !query || "guides help tutorial onboarding tour".includes(query);
  const showOffers = partnerMode !== "off" && (!query || "offers partners benefits brands".includes(query));
  const showPartnerPreview = __DEV__ && (!query || "partner placement design preview".includes(query));
  const showRecording = !query || "automatic recording tracking this phone iphone shortcuts setup".includes(query);
  return (
    <MenuScreen title="More" root action={
      <View style={{flexDirection:"row",alignItems:"center",gap:6}}><ThemeCycleButton/><NotificationButton unread={unread ?? 0} onPress={() => router.push("/notifications")} /></View>
    }>
      <ProfileSummary onPress={() => router.push("/profile")} />
      {showRecording ? <TrackingConsole /> : null}
      <TextField compact appearance="menu" label="Search tools" placeholder="Search tools" value={search} onChangeText={setSearch} autoCapitalize="none" autoCorrect={false} returnKeyType="search" leading={<Feather name="search" size={19} color={colors.textMuted} />} />
      <GuideSuggestion id="documents" enabled={flags?.statements === true && !query} />
      {!ready ? <SkeletonMenu testID="more-skeleton" groups={[6, 2, 3, 2]} /> : null}
      {ready ? groups.map((group) => (
        <MenuGroup key={group.title} title={group.title}>
          {group.links.map((link) => <GuideAnchor key={link.route} enabled={link.route !== "/statements" || flags?.statements === true} id={link.route === "/reports" ? "reports-entry" : link.route === "/statements" ? "statements-entry" : `tool-${link.route}`}><MenuRow role="link" icon={MORE_ICONS[link.route]} label={link.label} hint={link.showHint ? link.hint : undefined} onPress={() => router.push(link.route)} /></GuideAnchor>)}
        </MenuGroup>
      )) : null}
      {showOffers ? <MenuGroup title="Discover"><MenuRow role="link" icon="gift" label="Offers & partners" hint="Explore clearly labelled partner benefits" onPress={() => router.push("/partner-offers")}/></MenuGroup> : null}
      {showPartnerPreview ? <MenuGroup title="Design preview"><MenuRow role="link" icon="layout" label="Partner placement preview" hint="Review example advertising in the mobile app" onPress={() => router.push("/partner-preview")}/></MenuGroup> : null}
      {showGuides ? <MenuGroup title="Here to help"><GuideAnchor id="guides-entry"><MenuRow role="link" icon="help-circle" label="Guides & help" onPress={() => router.push("/guides")} /></GuideAnchor></MenuGroup> : null}
      {ready ? <SignOutRow title={null} /> : null}
      {ready && !groups.length && !showRecording && !showGuides && !showOffers && !showPartnerPreview ? <View style={styles.empty}><Feather name="search" size={32} color={colors.textMuted} /><Text variant="heading">No tools found</Text><Text color="textMuted">Try “wallet”, “report” or “settings”.</Text></View> : null}
    </MenuScreen>
  );
}
const useStyles = makeStyles((c) => StyleSheet.create({
  empty: { paddingVertical: 32, alignItems: "center", gap: 12 },
}));
