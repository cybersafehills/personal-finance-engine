import { useMessages } from "@/i18n/messages";
import { GuideAnchor } from "@/features/guides/GuideAnchor";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import Feather from "@expo/vector-icons/Feather";
import { router } from "expo-router";
import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Button, Card, Text } from "@/components/ds";
import type { Baseline } from "@/features/insights/intelligence";
import { paceStory } from "@/features/insights/story";
import type { CurrencyOverview } from "@/features/insights/types";
import type { Wallet } from "@/features/wallets/types";
import { STATUS_LABEL, PROVIDER_LABEL } from "@/features/wallets/display";
import { usePrivacy } from "@/features/privacy/PrivacyProvider";
import { formatMoney, localizeAmount, type SupportedCurrency } from "@/lib/money";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { compactMoney, retainedPercent } from "./live-data";
import { usePinnedSection } from "./usePinnedSection";
import { Donut } from "./Charts";

export function HomeSection({ title, subtitle, action, children, collapsible = false, dense = false, plain = false, pinScope, sectionId, guideId }: { title: string; subtitle?: string; action?: ReactNode; children: ReactNode; collapsible?: boolean; dense?: boolean; /** No card around it: a plain section on the page. */ plain?: boolean; pinScope?:string; sectionId?:string; guideId?:string }) {
  const styles=useStyles();const {colors}=useTheme();
  const t=useMessages().activity.home;
  const [localExpanded,setLocalExpanded]=useState(false);
  const pin=usePinnedSection(pinScope,sectionId);
  const expanded=pinScope ? pin.expanded : localExpanded;
  const toggle=()=>pinScope ? pin.toggle() : setLocalExpanded(!localExpanded);
  const heading=<View style={{flex:1,gap:3,minHeight:44,justifyContent:"center"}}><Text variant="heading" style={styles.sectionTitle}>{title}</Text>{subtitle?<Text variant="caption" color="textMuted" style={styles.small}>{subtitle}</Text>:null}</View>;
  const guideHeading=guideId?<GuideAnchor id={guideId} style={{flex:1}}>{heading}</GuideAnchor>:heading;
  const Frame = plain ? View : Card;
  return <Frame style={plain ? styles.plainSection : [styles.section,dense&&styles.denseSection]}>
    {collapsible ? <View style={styles.sectionHeading}><Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{expanded}} onPress={toggle} style={styles.collapseTitle}>{guideHeading}</Pressable>{action}{pinScope?<Pressable accessibilityRole="button" accessibilityLabel={pin.pinned?t.unpin(title):t.pin(title)} accessibilityState={{selected:pin.pinned}} onPress={()=>pin.pin(!pin.pinned)} hitSlop={{left:4,right:4}} style={styles.sectionControl}><MaterialCommunityIcons name={pin.pinned?"pin":"pin-off"} size={17} color={colors.accent}/></Pressable>:null}<Pressable accessibilityRole="button" accessibilityLabel={expanded?t.collapse(title):t.expand(title)} onPress={toggle} hitSlop={{left:4,right:4}} style={styles.sectionControl}><Feather name={expanded?"chevron-up":"chevron-down"} size={17} color={colors.textMuted}/></Pressable></View>:<View style={styles.sectionHeading}>{guideHeading}{action}</View>}
    {pinScope&&pin.error?<Text variant="caption" color="attention">{pin.error}</Text>:null}
    {!collapsible||expanded?children:null}
  </Frame>;
}
export function HomeLink({ label, onPress }: { label: string; onPress(): void }) {
  const styles = useStyles();
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [styles.linkButton, pressed && styles.pressed]}><Text variant="label" color="accent" style={styles.linkText}>{label}</Text></Pressable>;
}

export { WalletCarousel as HeroBalance } from "./WalletCarousel";

export function TodayStats({ currency, today, available, pending = false }: { currency: SupportedCurrency; today: CurrencyOverview | null; available: boolean; pending?: boolean }) {
  const { amountsHidden } = usePrivacy();
  const styles = useStyles();
  const t = useMessages().activity.home;
  const money = (amount: bigint) => amountsHidden ? "••••••" : available ? compactMoney(amount,currency) : "—";
  return <View style={{gap:6}}>
    <View style={styles.dailyPrimary}>{[{label:t.receivedToday,amount:today?.moneyInMinor ?? 0n,positive:true},{label:t.spentToday,amount:today?.moneyOutMinor ?? 0n,positive:false}].map(item => <View key={item.label} style={styles.dailyCard}><Text variant="caption" color="textMuted">{item.label}</Text><Text variant="title" color={item.positive ? "moneyPositive" : "textPrimary"} tabular adjustsFontSizeToFit numberOfLines={1}>{money(item.amount)}</Text></View>)}</View>
    {!available ? <Text variant="caption" color="textMuted">{pending ? t.updatingToday : t.todayUnavailable}</Text> : null}
  </View>;
}

export function CashFlow({ currency, current, available, message, pace = null, chart }: { currency: SupportedCurrency; current: CurrencyOverview | null; available: boolean; message: string; pace?: Baseline | null; chart?: ReactNode }) {
  const { amountsHidden } = usePrivacy();
  const styles = useStyles();
  const money = (amount: bigint) => amountsHidden ? "••••••" : compactMoney(amount,currency);
  const t = useMessages().activity.home;
  const income=current?.moneyInMinor ?? 0n, expense=current?.moneyOutMinor ?? 0n;
  const retained=retainedPercent(income,expense);
  return <HomeSection title={t.thisMonth} dense action={<Text variant="caption" color="textMuted">{currency}</Text>}>
    <View style={styles.monthlyFooter}>
      {available ? <>
        <View style={styles.cashColumns}>{[{label:t.income,amount:income},{label:t.spent,amount:expense}].map(item => <View key={item.label} style={{flex:1,gap:2}}><Text variant="caption" color="textMuted" style={styles.small}>{item.label}</Text><Text variant="title" tabular adjustsFontSizeToFit numberOfLines={1}>{money(item.amount)}</Text></View>)}</View>
        <View style={styles.retentionTrack} accessibilityRole="progressbar" accessibilityLabel={t.keptShareLabel} accessibilityValue={!amountsHidden && retained !== null ? {min:0,max:100,now:Math.round(Math.max(0,Math.min(100,retained)))} : undefined}><View style={[styles.retentionFill,{width:`${amountsHidden || retained===null ? 0 : Math.max(0,Math.min(100,retained))}%`}]}/></View>
        <Text variant="caption" color="textMuted" style={styles.small}>{amountsHidden ? t.amountsHidden : retained===null ? t.noIncomeYet : retained<0 ? t.spentMore(compactMoney(expense-income,currency)) : t.kept(Math.round(retained))}</Text>
        {pace ? <Pressable accessibilityRole="button" accessibilityLabel={t.seePace(paceStory(pace, amountsHidden).title)} onPress={() => router.push({ pathname: "/forecast", params: { section: "pace" } })} style={styles.paceLink}><Text variant="caption" color="accent" style={styles.small}>{t.paceLine(paceStory(pace, amountsHidden).title)}</Text></Pressable> : null}
        <Text variant="caption" color="textMuted" style={styles.comparisonNote}>{t.ownMovesNotCounted}</Text>
      </> : <Text variant="caption" color="textMuted">{message}</Text>}
    </View>
    {chart}
  </HomeSection>;
}

export function Spending({ current, available, message, scope }: { current: CurrencyOverview | null; available: boolean; message: string; scope?:string }) {
  const { colors } = useTheme();
  const { amountsHidden } = usePrivacy();
  const styles = useStyles();
  const msg = useMessages().activity;
  const t = msg.home;
  const rows = (current?.byCategory ?? []).filter((c) => c.amountMinor !== 0n).sort((a, b) => a.amountMinor > b.amountMinor ? -1 : 1);
  const negative = rows.some((c) => c.amountMinor < 0n);
  const currency = current?.currency ?? "RWF";
  const slices = rows.length > 4 ? [...rows.slice(0, 3).map((r) => ({ label: r.category, amount: r.amountMinor, category: r.category })), { label: t.other, amount: rows.slice(3).reduce((s, r) => s + r.amountMinor, 0n), category: null }] : rows.map((r) => ({ label: r.category, amount: r.amountMinor, category: r.category }));
  const palette = [colors.chartIncome, colors.chartExpense, colors.chartFood, colors.chartOther];
  const sum = slices.reduce((s, p) => s + p.amount, 0n);
  return <HomeSection guideId="home-spending" title={t.spendingBreakdown} subtitle={t.whereMoneyGoes} collapsible pinScope={scope} sectionId="spending" dense>
    {!available ? <Text color="textMuted">{message}</Text> : !rows.length ? <Text color="textMuted">{t.categoriesAfterExpense}</Text> : negative ? <><Text color="textMuted">{t.netIncludesRefunds}</Text>{rows.map((r) => <View key={r.category} style={styles.walletRow}><Text>{msg.categoryName(r.category)}</Text><Text>{amountsHidden ? "••••••" : formatMoney(r.amountMinor, currency)}</Text></View>)}</> : <View style={styles.breakdown}>
      <Donut slices={slices.map((s, i) => ({ ...s, color: palette[i] }))} total={<><Text variant="heading" tabular numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ textAlign: "center" }}>{amountsHidden ? "••••" : compactMoney(current?.moneyOutMinor ?? sum, currency).replace(currency + " ", "").replace("\u00a0" + currency, "")}</Text><Text variant="caption" color="textMuted" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ textAlign: "center" }}>{t.totalSpent}</Text></>} />
      <View style={styles.categoryGrid}>{slices.map((s, i) => <Pressable key={s.label} accessibilityRole="button" accessibilityLabel={`${msg.categoryName(s.label)}, ${amountsHidden ? t.amountHidden : formatMoney(s.amount, currency)}`} onPress={() => router.navigate({ pathname: "/transactions", params: { focusSearch:"", category: s.category ?? "", accountId:"", walletName:"", period: "month", reset: String(Date.now()) } })} style={styles.category}>
        <View style={{flexDirection:"row",alignItems:"center",gap:4}}><View style={[styles.dot, { backgroundColor: palette[i] }]} /><Text variant="caption" numberOfLines={2} color="textMuted" style={{ flex: 1,fontSize:11,lineHeight:15 }}>{msg.categoryName(s.label)}</Text></View><Text variant="caption">{sum > 0n ? localizeAmount((Number(s.amount * 10000n / sum) / 100).toFixed(1)) : "0"}%</Text>
      </Pressable>)}</View>
    </View>}
  </HomeSection>;
}

export function WalletPanel({ wallets, message, manage = true }: { wallets: Wallet[] | null; message: string; manage?: boolean }) {
  const { colors } = useTheme();
  const { amountsHidden } = usePrivacy();
  const styles = useStyles();
  const t = useMessages().activity.home;
  const b = useMessages().balance;
  return <HomeSection guideId="home-wallets" title={t.yourWallets} action={manage ? <GuideAnchor id="home-wallets-manage"><HomeLink label={t.manage} onPress={() => router.push("/wallets")} /></GuideAnchor> : undefined}>
    {wallets === null ? <Text color="textMuted">{message}</Text> : !wallets.length ? <View style={{ gap: 10 }}><Text color="textMuted">{b.noWalletsHome}</Text><Button label={b.addWallet} variant="secondary" onPress={() => router.push("/set-balance")} /></View> : wallets.map((w) => <Pressable accessibilityRole="button" accessibilityLabel={t.openWallet(w.name)} key={w.id} style={styles.walletRow} onPress={() => router.push({pathname:"/wallet/[id]",params:{id:w.id}})}>
      <View style={styles.walletIcon}><Feather name={w.provider === "cash" ? "dollar-sign" : w.provider.includes("money") || w.provider.includes("momo") ? "smartphone" : "credit-card"} size={18} color={colors.accent} /></View>
      <View style={{ flex: 1, gap: 5 }}><View style={styles.walletTop}><Text variant="bodyStrong" numberOfLines={2} style={styles.walletName}>{w.name}</Text><Text variant="bodyStrong" tabular style={styles.walletAmount}>{amountsHidden ? "••••••" : w.balance.amountMinor === null ? "—" : formatMoney(w.balance.amountMinor, w.currency)}</Text></View><Text variant="caption" color="textMuted" style={styles.small}>{PROVIDER_LABEL[w.provider] ?? w.provider} · {STATUS_LABEL[w.balance.status]}</Text></View>
      <Feather name="chevron-right" size={15} color={colors.textMuted} />
    </Pressable>)}
  </HomeSection>;
}

const useStyles = makeStyles((c) => StyleSheet.create({
  retentionTrack:{height:4,borderRadius:2,backgroundColor:c.borderSubtle,overflow:"hidden",marginTop:4},
  retentionFill:{height:4,borderRadius:2,backgroundColor:c.chartIncome},
  paceLink: { minHeight: 32, justifyContent: "center" },
  comparisonNote:{fontSize:12,lineHeight:16},
  denseSection: { padding:14,gap:6 },
  plainSection: { gap:4 },
  dailyPrimary: { flexDirection:"row",gap:12 },
  dailyCard: { flex:1,gap:2,paddingHorizontal:16,paddingVertical:12,borderRadius:20,borderCurve:"continuous",backgroundColor:c.surface },
  monthlyFooter: { backgroundColor:c.surface,padding:12,borderRadius:16,gap:6 },
  sectionTitle: { fontSize: 17, lineHeight: 22 },
  small: { fontSize: 13, lineHeight: 18 },
  collapseTitle:{flex:1,minWidth:0,minHeight:44,justifyContent:"center"},
  sectionControl:{width:36,minHeight:44,alignItems:"center",justifyContent:"center"},
  walletTop: { flexDirection:"row", flexWrap:"wrap", alignItems:"baseline", gap:6 },
  walletName: { flexGrow:1, flexBasis:110 },
  walletAmount: { flexShrink:1 },
  section: { padding: 16, gap: 12 },
  sectionHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 2 },
  linkText: { textDecorationLine: "underline" },
  linkButton: { minHeight: 44, paddingHorizontal: 4, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  pressed: { backgroundColor: c.accentBg },
  cashColumns: { flexDirection: "row", gap: 12 },
  breakdown: { flexDirection: "row", alignItems: "center", gap: 10, flexWrap: "wrap" },
  categoryGrid:{flex:1,flexDirection:"row",flexWrap:"wrap",gap:6},
  category: { minHeight: 52,flexBasis:"46%",flexGrow:1,justifyContent:"center",gap:3,paddingVertical:4 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  walletRow: { flexDirection: "row", gap: 10, alignItems: "center", justifyContent: "space-between", padding: 12, minHeight: 68, borderRadius: 16, borderWidth: 1, borderColor: c.borderSubtle },
  walletIcon: { width: 34, height: 38, borderRadius: 10, backgroundColor: c.accentBg, alignItems: "center", justifyContent: "center" },
}));
