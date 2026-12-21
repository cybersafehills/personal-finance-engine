import { router, useLocalSearchParams } from "expo-router";
import { useCallback } from "react";
import { View } from "react-native";
import { fetchInsights, fetchWallets } from "@/api/mobile-api";
import { Button, Card, EmptyState, Screen, ScreenHeader, SkeletonBlock, SkeletonRows, Text } from "@/components/ds";
import { radii } from "@/theme/tokens";
import { WalletCard } from "@/features/wallets/WalletCard";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { getTransactions } from "@/features/transactions/queries";
import { TransactionItem } from "@/features/transactions/TransactionItem";
import { useSenderSlots } from "@/features/transfer-photos/useSenderSlots";
import { HomeLink, HomeSection } from "@/features/home/HomeCards";
import { currencyBlock, homePeriods, compactMoney } from "@/features/home/live-data";
import { usePrivacy } from "@/features/privacy/PrivacyProvider";
import { useQuery } from "@/hooks/useQuery";
import { getMessages, useMessages } from "@/i18n/messages";
import { formatDateTime } from "@/lib/kigali-time";

export default function WalletDetail() {
  const { id } = useLocalSearchParams<{id?:string}>();
  const { activeId } = useActiveSpace();
  return <WalletDetails key={`${activeId}:${id}`} id={typeof id === "string" ? id : ""} workspaceId={activeId} />;
}
function WalletDetails({id,workspaceId}:{id:string;workspaceId:string|null}) {
  const { amountsHidden } = usePrivacy();
  const m = useMessages().spaces;
  const t = m.wallets.detail;
  const load = useCallback(() => {if (!workspaceId || !id) throw new Error(getMessages().spaces.wallets.detail.selectWallet); return fetchWallets();},[workspaceId,id]);
  const wallets = useQuery(load,{refreshIntervalMs:60000,cacheKey:`wallet:${id}:wallets`});
  const wallet = wallets.data?.ok ? wallets.data.wallets.find(w => w.id === id) : null;
  const loadActivity = useCallback(async () => workspaceId && id ? getTransactions({workspaceId,accountId:id,limit:10}) : null,[workspaceId,id]);
  const activity = useQuery(loadActivity,{refreshIntervalMs:60000,cacheKey:`wallet:${id}:activity`});
  const senders = useSenderSlots(activity.data ?? [], activity.data);
  const loadFlow = useCallback(async () => {
    if (!workspaceId || !id) return null;
    const period=homePeriods(new Date());
    return fetchInsights({from:period.from,to:period.to,accountIds:[id]});
  },[workspaceId,id]);
  const flow = useQuery(loadFlow,{refreshIntervalMs:60000,cacheKey:`wallet:${id}:flow`});
  const refresh = () => {wallets.refresh();activity.refresh();flow.refresh();};
  if (wallets.error || (wallets.data && !wallets.data.ok)) return <Screen><ScreenHeader title={t.title} /><EmptyState title={wallets.error ?? (wallets.data && !wallets.data.ok ? m.bearer(wallets.data.message) : t.unavailable)} action={<Button label={t.tryAgain} onPress={refresh} />} /></Screen>;
  if (!wallets.data) return <Screen><ScreenHeader title={t.title} /><SkeletonBlock testID="wallet-skeleton" height={160} radius={radii.card} /><SkeletonBlock height={52} radius={radii.control} /><SkeletonBlock height={120} radius={radii.card} /><SkeletonRows count={3} label={t.loading} /></Screen>;
  if (!wallet) return <Screen><ScreenHeader title={t.title} /><EmptyState title={t.notFound} description={t.chooseFromSpace} action={<Button label={t.yourWallets} onPress={() => router.replace("/wallets")} />} /></Screen>;
  const month=currencyBlock(flow.data ?? undefined,wallet.currency);
  return <Screen>
    <ScreenHeader title={wallet.name} subtitle={`${wallet.currency}${wallet.isPrimary ? ` · ${t.primary}` : ""}`} />
    <WalletCard key={wallet.id} wallet={wallet} onSaved={refresh} />
    <Button label={t.addTransaction} variant="secondary" onPress={() => router.push({pathname:"/add-transaction",params:{accountId:wallet.id}})} />
    <HomeSection title={t.thisMonth}>
      {flow.error || (flow.data && !flow.data.ok) ? <View style={{gap:8}}><Text variant="caption">{flow.error ?? (flow.data && !flow.data.ok ? flow.data.message : t.summaryUnavailable)}</Text><Button label={t.retrySummary} variant="ghost" onPress={flow.refresh} /></View> : flow.data?.ok ? <View style={{flexDirection:"row",gap:12}}>{[{label:t.income,amount:month?.moneyInMinor ?? 0n},{label:t.expenses,amount:month?.moneyOutMinor ?? 0n}].map(item => <View key={item.label} style={{flex:1,gap:5}}><Text variant="caption" color="textMuted">{item.label}</Text><Text variant="bodyStrong">{amountsHidden ? "••••••" : compactMoney(item.amount,wallet.currency)}</Text></View>)}</View> : <SkeletonBlock height={44} radius={radii.control} />}
      <Text variant="caption" color="textMuted">{t.settledOnly}</Text>
    </HomeSection>
    <HomeSection title={t.activity} action={<HomeLink label={t.viewAll} onPress={() => router.navigate({pathname:"/transactions",params:{focusSearch:"",accountId:wallet.id,walletName:wallet.name,category:"",period:"all",reset:String(Date.now())}})} />}>
      {activity.error ? <EmptyState title={t.activityFailed} action={<Button label={t.retryActivity} onPress={activity.refresh} />} /> : null}
      {activity.data === null && !activity.error ? <SkeletonRows count={3} label={t.loadingActivity} /> : !activity.data?.length && !activity.error ? <Text variant="caption">{t.noTransactions}</Text> : activity.data?.map(t => <TransactionItem key={t.id} transaction={t} showDate compact sender={senders.get(t.id)} />)}
    </HomeSection>
    <Card><Text variant="caption" color="textMuted">{wallet.latestTxnAt ? t.latest(formatDateTime(wallet.latestTxnAt)) : t.noActivity}</Text></Card>
    <Button label={t.refresh} variant="ghost" onPress={refresh} />
  </Screen>;
}
