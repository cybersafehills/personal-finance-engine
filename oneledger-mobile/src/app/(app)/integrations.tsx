import Feather from "@expo/vector-icons/Feather";
import { router } from "expo-router";
import { useCallback } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";

import { Button, EmptyState, Text } from "@/components/ds";
import { useSession } from "@/features/auth/SessionProvider";
import { AccountExportCard } from "@/features/integrations/AccountExportCard";
import { loadIntegrations } from "@/features/integrations/queries";
import { MenuGroup, MenuRow, MenuScreen } from "@/features/settings/MenuUI";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { TrackingConsole } from "@/features/tracking/TrackingConsole";
import { PROVIDER_LABEL } from "@/features/wallets/display";
import { useQuery } from "@/hooks/useQuery";
import { useOffline } from "@/offline/offline-context";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { getMessages, useMessages } from "@/i18n/messages";

export default function Integrations() {
  const { colors } = useTheme();
  const styles = useStyles();
  const t = useMessages().account.integrations;
  const { activeId, active } = useActiveSpace();
  const { session } = useSession();
  const { status } = useOffline();
  const load = useCallback(() => {
    if (!activeId) return Promise.reject(new Error(getMessages().account.integrations.chooseSpace));
    return loadIntegrations(activeId);
  }, [activeId]);
  const { data, error, loading, refreshing, refresh } = useQuery(load);

  if (!data) return <MenuScreen title={t.title} anchor="Integrations">
    {loading ? <ActivityIndicator accessibilityLabel={t.loading} color={colors.accent}/> : <EmptyState title={error ?? t.loadFailed} action={<Button label={t.tryAgain} onPress={refresh}/>}/>}
  </MenuScreen>;
  if (!data.enabled) return <MenuScreen title={t.title} anchor="Integrations"><EmptyState title={t.notForSpace} action={<Button label={t.backToMore} variant="secondary" onPress={() => router.replace("/more")}/>}/></MenuScreen>;

  return <MenuScreen title={t.title} anchor="Integrations" action={<Button label={refreshing ? t.refreshing : t.refresh} variant="ghost" size="sm" loading={refreshing} onPress={refresh}/>}>
    {error ? <Text color="attention" accessibilityRole="alert">{t.refreshFailed}</Text> : null}
    <View style={styles.overview}>
      <View style={styles.heading}><Feather name="link" size={24} color={colors.accent}/><Text variant="heading" color="menuText">{active?.name ?? t.yourSpace}</Text></View>
      <Text color="menuMuted">{data.accounts === null ? t.accountsUnavailable : t.accountCount(data.accounts.length)}</Text>
    </View>
    <TrackingConsole />
    <MenuGroup title={t.bringIn}>
      <MenuRow role="link" icon="download" label={t.importStatement} hint={t.csv} onPress={() => router.push("/import-statement")}/>
      <MenuRow role="link" icon="credit-card" label={t.manageAccounts} onPress={() => router.push("/accounts")}/>
    </MenuGroup>
    {data.accounts === null ? <MenuGroup title={t.accounts}><MenuRow label={t.accountsFailed} hint={t.tapRefresh} onPress={refresh}/></MenuGroup> : data.accounts.length ? <MenuGroup title={t.accounts} footer={data.accounts.length > 4 ? t.seeAll : undefined}>
      {data.accounts.slice(0,4).map(account => <MenuRow key={account.id} icon="credit-card" label={account.name} hint={`${PROVIDER_LABEL[account.provider] ?? account.provider} · ${account.currency}`} value={account.isMain ? t.main : undefined}/>)}
    </MenuGroup> : null}
    <MenuGroup title={t.reportsFiles}>
      {data.flags.statements !== false ? <MenuRow role="link" icon="file-text" label={t.statements} onPress={() => router.push("/statements")}/> : null}
      <MenuRow role="link" icon="bar-chart-2" label={t.reports} onPress={() => router.push("/reports")}/>
    </MenuGroup>
    <MenuGroup title={t.thisDevice}><MenuRow role="link" icon="refresh-cw" label={t.sync} value={status.label} valueBelow onPress={() => router.push("/sync")}/></MenuGroup>
    {session?.user.id ? <AccountExportCard key={`${session.user.id}:${activeId}`}/> : null}
  </MenuScreen>;
}

const useStyles = makeStyles(c => StyleSheet.create({
  overview: { backgroundColor: c.surface, borderRadius: 28, padding: 20, gap: 10 },
  heading: { flexDirection: "row", alignItems: "center", gap: 10 },
}));
