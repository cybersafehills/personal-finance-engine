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

export default function Integrations() {
  const { colors } = useTheme();
  const styles = useStyles();
  const { activeId, active } = useActiveSpace();
  const { session } = useSession();
  const { status } = useOffline();
  const load = useCallback(() => {
    if (!activeId) return Promise.reject(new Error("Choose a Space to view its integrations."));
    return loadIntegrations(activeId);
  }, [activeId]);
  const { data, error, loading, refreshing, refresh } = useQuery(load);

  if (!data) return <MenuScreen title="Integrations">
    {loading ? <ActivityIndicator accessibilityLabel="Loading integrations" color={colors.accent}/> : <EmptyState title={error ?? "Integrations couldn’t be loaded."} action={<Button label="Try again" onPress={refresh}/>}/>}
  </MenuScreen>;
  if (!data.enabled) return <MenuScreen title="Integrations"><EmptyState title="Integrations aren’t available for this Space." action={<Button label="Back to Settings" variant="secondary" onPress={() => router.replace("/settings")}/>}/></MenuScreen>;

  return <MenuScreen title="Integrations" action={<Button label={refreshing ? "Refreshing" : "Refresh"} variant="ghost" size="sm" loading={refreshing} onPress={refresh}/>}>
    {error ? <Text color="attention" accessibilityRole="alert">Couldn’t refresh. Showing the last loaded information for this Space.</Text> : null}
    <View style={styles.overview}>
      <View style={styles.heading}><Feather name="link" size={24} color={colors.accent}/><Text variant="heading" color="menuText">{active?.name ?? "Your Space"}</Text></View>
      <Text color="menuMuted">{data.accounts === null ? "Financial account details are currently unavailable." : `${data.accounts.length} active financial ${data.accounts.length === 1 ? "account" : "accounts"}`}</Text>
    </View>
    <TrackingConsole />
    <MenuGroup title="Bring records in">
      <MenuRow role="link" icon="download" label="Import a statement" hint="CSV file" onPress={() => router.push("/import-statement")}/>
      <MenuRow role="link" icon="credit-card" label="Manage financial accounts" onPress={() => router.push("/accounts")}/>
    </MenuGroup>
    {data.accounts === null ? <MenuGroup title="Financial accounts"><MenuRow label="Couldn’t load your accounts" hint="Tap to refresh" onPress={refresh}/></MenuGroup> : data.accounts.length ? <MenuGroup title="Financial accounts" footer={data.accounts.length > 4 ? "Open Manage financial accounts to see the full list." : undefined}>
      {data.accounts.slice(0,4).map(account => <MenuRow key={account.id} icon="credit-card" label={account.name} hint={`${PROVIDER_LABEL[account.provider] ?? account.provider} · ${account.currency}`} value={account.isMain ? "Main" : undefined}/>)}
    </MenuGroup> : null}
    <MenuGroup title="Reports & files">
      {data.flags.statements !== false ? <MenuRow role="link" icon="file-text" label="Statements" onPress={() => router.push("/statements")}/> : null}
      <MenuRow role="link" icon="bar-chart-2" label="Reports" onPress={() => router.push("/reports")}/>
    </MenuGroup>
    <MenuGroup title="This device"><MenuRow role="link" icon="refresh-cw" label="Device sync" value={status.label} valueBelow onPress={() => router.push("/sync")}/></MenuGroup>
    {session?.user.id ? <AccountExportCard key={`${session.user.id}:${activeId}`}/> : null}
  </MenuScreen>;
}

const useStyles = makeStyles(c => StyleSheet.create({
  overview: { backgroundColor: c.surface, borderRadius: 28, padding: 20, gap: 10 },
  heading: { flexDirection: "row", alignItems: "center", gap: 10 },
}));
