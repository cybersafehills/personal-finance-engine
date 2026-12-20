import { getMessages, useMessages } from "@/i18n/messages";
import { GuideAnchor } from "@/features/guides/GuideAnchor";
import Feather from "@expo/vector-icons/Feather";
import { router } from "expo-router";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View, type ScrollViewInstance } from "react-native";
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from "react-native-svg";
import { useNavigationChrome } from "@/components/shell/NavigationChromeContext";
import { Text } from "@/components/ds";
import { AnimatedAmount } from "@/components/motion/AnimatedAmount";
import { usePrivacy } from "@/features/privacy/PrivacyProvider";
import { balancePrompt } from "@/features/wallets/balance-prompt";
import { STATUS_LABEL } from "@/features/wallets/display";
import type { Wallet } from "@/features/wallets/types";
import type { CurrentBalance } from "@/features/transactions/queries";
import { deviceStore } from "@/lib/device-store";
import { formatMoney, type SupportedCurrency } from "@/lib/money";
import { formatDateTime } from "@/lib/kigali-time";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { BalanceTrend } from "./BalanceTrend";
import { landingWalletKey, landingWallets } from "./wallet-order";
import { HomeSpaceSwitcher } from "./HomeSpaceSwitcher";

type Props = { /** The budget ring, shown on cards in its currency. */ corner?: ReactNode; cornerCurrency?: SupportedCurrency; /** Told which wallet is on show. */ onWalletChange?: (wallet: Wallet | null) => void; /** Home has its own "record" tile below, so the card leaves it out. */ hideAdd?: boolean; wallets: Wallet[] | null; currency: SupportedCurrency; fallback: CurrentBalance | null; loading: boolean; preferenceScope?: string };
export function WalletCarousel({ wallets, fallback, loading, preferenceScope, corner, cornerCurrency, onWalletChange, hideAdd = false }: Props) {
  const styles = useStyles();
  const t = useMessages().activity.home;
  const window = useWindowDimensions();
  const [width, setWidth] = useState(Math.max(1,Math.min(448,window.width-40)));
  const [preferredId, setPreferredId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const interacted = useRef(false);
  const pager = useRef<ScrollViewInstance>(null);
  useEffect(() => {
    if (!preferenceScope) return;
    let active = true;
    void deviceStore.get(landingWalletKey(preferenceScope)).then(value => {
      if (!active || interacted.current) return;
      setPreferredId(value);
      setSelectedId(value);
    }).catch(() => {});
    return () => { active=false; };
  },[preferenceScope]);
  const ordered = landingWallets(wallets ?? [],preferredId);
  const selectedIndex = Math.max(0,ordered.findIndex(w => w.id === selectedId));
  const dotStart=Math.max(0,Math.min(selectedIndex-2,ordered.length-5));
  const visibleDots=ordered.slice(dotStart,dotStart+5);
  function choose(index: number) {
    interacted.current=true;
    setSelectedId(ordered[index].id);
    pager.current?.scrollTo({x:index*width,animated:true});
  }
  async function saveDefault(accountId:string) {
    if (!ordered.some(w=>w.id===accountId) || !preferenceScope || saving) return;
    interacted.current=true;
    setSaving(true);setError(null);
    try {
      await deviceStore.set(landingWalletKey(preferenceScope),accountId);
      setPreferredId(accountId);setSelectedId(accountId);
      pager.current?.scrollTo({x:0,animated:false});
    } catch { setError(t.saveDefaultFailed); }
    finally { setSaving(false); }
  }
  const selected = ordered[selectedIndex];
  const shownId = selected?.id ?? null;
  useEffect(() => { onWalletChange?.(selected ?? null); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shownId, selected?.name]);
  return <View style={{gap:4}} onLayout={({nativeEvent:{layout}}) => setWidth(Math.max(1,layout.width))}>
    {ordered.length>1?<View testID="wallet-controls" style={styles.controls}><Pressable accessibilityRole="button" accessibilityLabel={t.nextWallet} accessibilityHint={t.nextWalletHint} accessibilityValue={{text:t.walletPosition(selectedIndex+1,ordered.length,selected.name)}} onPress={()=>choose((selectedIndex+1)%ordered.length)} hitSlop={{top:8,bottom:8}} style={styles.dots}>{visibleDots.map((w,i)=><View key={w.id} style={[styles.dot,i+dotStart===selectedIndex&&styles.activeDot]}/>)}</Pressable></View>:null}
    {ordered.length ? <ScrollView testID="wallet-carousel" ref={pager} horizontal pagingEnabled directionalLockEnabled showsHorizontalScrollIndicator={false} onScrollBeginDrag={() => {interacted.current=true;}} contentOffset={{x:selectedIndex*width,y:0}} onMomentumScrollEnd={({nativeEvent}) => {interacted.current=true;const index=Math.max(0,Math.min(ordered.length-1,Math.round(nativeEvent.contentOffset.x/width)));setSelectedId(ordered[index].id);}}>
      {ordered.map((wallet,i) => <View key={wallet.id} style={{width}} accessibilityElementsHidden={i!==selectedIndex} importantForAccessibility={i===selectedIndex ? "auto" : "no-hide-descendants"}><WalletBalanceCard hideAdd={hideAdd} corner={!cornerCurrency || wallet.currency === cornerCurrency ? corner : undefined} guideEnabled={i === selectedIndex} wallet={wallet} loading={loading} defaultOnLaunch={i===0} saving={saving} onMakeDefault={preferenceScope?()=>void saveDefault(wallet.id):undefined} /></View>)}
    </ScrollView> : <WalletBalanceCard hideAdd={hideAdd} corner={corner} fallback={wallets === null ? fallback : null} known={wallets !== null} loading={loading} />}
    {error ? <Text variant="caption" color="attention">{error}</Text> : null}
  </View>;
}

/** Unsynced entries never alter the reported balance; the estimate says what it would be with them. */
export function pendingNote(balance:CurrentBalance,hidden:boolean):string {
  const count=balance.pendingCount ?? 0;
  const t=getMessages().activity.home;
  const note=t.localChanges(count);
  return hidden ? note : `${note} ${t.estimatedBalance(formatMoney(BigInt(balance.amountRwf+(balance.pendingEffectRwf ?? 0)),"RWF"))}`;
}

function WalletBalanceCard({hideAdd=false,corner,wallet,fallback,known=true,loading,defaultOnLaunch=false,saving=false,onMakeDefault,guideEnabled=true}:{hideAdd?:boolean;corner?:ReactNode;guideEnabled?:boolean;wallet?:Wallet;fallback?:CurrentBalance|null;/** false while the wallet list is loading or failed: "no wallet" is then unknown, not true. */known?:boolean;loading:boolean;defaultOnLaunch?:boolean;saving?:boolean;onMakeDefault?:()=>void}) {
  const styles=useStyles();
  const {colors}=useTheme();
  const msg=useMessages();
  const t=msg.activity.home;
  const {amountsHidden,toggleAmountsHidden}=usePrivacy();
  const {payOn,requestsOn,assistedOn}=useNavigationChrome();
  const [size,setSize]=useState({width:0,height:0});
  // The rolling digits are a little shorter than the resting line; holding its height stops the card jumping.
  const [lineHeight,setLineHeight]=useState(0);
  const id=useId().replace(/[^a-zA-Z0-9]/g,"");
  const amount=wallet ? wallet.balance.amountMinor : fallback ? BigInt(fallback.amountRwf) : null;
  const asOf=wallet ? wallet.balance.asOf : fallback?.asOfIso;
  const label=wallet?.name ?? (fallback ? t.lastReported : t.yourWallet);
  const currency=wallet?.currency ?? "RWF";
  const money=amountsHidden ? "••••••" : amount !== null ? formatMoney(amount,currency) : loading ? msg.common.loading : "—";
  // The currency code is set smaller than the figure; the text itself is unchanged.
  const prefix=money.startsWith(`${currency} `) ? `${currency} ` : "";
  // Only when we know there is no balance: never while loading or unknown, nor over the legacy figure.
  const prompt=loading || (!wallet && (fallback || !known)) ? null : balancePrompt(wallet);
  const openPrompt=()=>router.push(wallet ? {pathname:"/set-balance",params:{accountId:wallet.id}} : "/set-balance");
  const addButton=(round:boolean)=><GuideAnchor id="add-transaction" enabled={guideEnabled} style={round?undefined:{flex:1}}><Pressable accessibilityRole="button" accessibilityLabel={wallet ? t.addTransactionTo(wallet.name) : t.addTransaction} onPress={()=>router.push(wallet ? {pathname:"/add-transaction",params:{accountId:wallet.id}} : "/add-transaction")} style={({pressed})=>[styles.pill,round&&styles.round,pressed&&styles.pressed]}><Feather name="plus" size={20} color={colors.onSolid}/>{round?null:<Text variant="bodyStrong" color="onSolid">{t.addTransaction}</Text>}</Pressable></GuideAnchor>;
  return <View style={{gap:6}}>
    <GuideAnchor id="overview" enabled={guideEnabled}><View testID="balance-card" style={styles.card} onLayout={({nativeEvent:{layout}})=>setSize(old=>old.width===layout.width&&old.height===layout.height?old:{width:layout.width,height:layout.height})}>
      <Svg testID="balance-card-background" width={size.width} height={size.height} viewBox="0 0 360 220" preserveAspectRatio="none" style={StyleSheet.absoluteFill} accessible={false} pointerEvents="none"><Defs><LinearGradient id={id} x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor={colors.homeGradientStart}/><Stop offset="1" stopColor={colors.homeGradientEnd}/></LinearGradient></Defs><Rect width={360} height={220} fill={`url(#${id})`}/><Path d="M150 0H220L360 140V210Z" fill={colors.onSolid} fillOpacity={0.05}/><Path d="M256 0H304L360 56V104Z" fill={colors.onSolid} fillOpacity={0.07}/></Svg>
      <View style={styles.cardTop}><Pressable accessibilityRole="button" accessibilityLabel={wallet ? t.viewWallet(wallet.name) : t.viewWallets} onPress={()=>router.push(wallet ? {pathname:"/wallet/[id]",params:{id:wallet.id}} : "/wallets")} style={styles.name}><Text variant="label" color="onSolid" numberOfLines={2} style={{flexShrink:1}}>{label}</Text><Feather name="chevron-right" size={16} color={colors.onSolid}/></Pressable>{wallet?<Pressable accessibilityRole="button" accessibilityLabel={defaultOnLaunch?t.isDefault(wallet.name):t.useOnLaunch(wallet.name)} disabled={defaultOnLaunch||saving||!onMakeDefault} onPress={onMakeDefault} style={styles.defaultButton}><Feather name="star" size={13} color={defaultOnLaunch ? colors.brandAmber : colors.onSolid}/><Text variant="caption" color="onSolid" style={{fontSize:11,lineHeight:15}}>{saving?t.saving:defaultOnLaunch?t.default:t.setDefault}</Text></Pressable>:null}<Pressable accessibilityRole="button" accessibilityLabel={amountsHidden ? t.showBalances : t.hideBalances} onPress={toggleAmountsHidden} style={styles.eye}><Feather name={amountsHidden ? "eye-off" : "eye"} size={20} color={colors.brandAmber}/></Pressable></View>
      <View testID="balance-line" style={[styles.balanceLine,lineHeight>0&&{minHeight:lineHeight}]} onLayout={({nativeEvent:{layout}})=>setLineHeight(layout.height)}>{/* Only a confirmed balance rolls when it changes; a figure too long to fit unshrunk does not. */}<AnimatedAmount value={money.slice(prefix.length)} identity={wallet?.id} enabled={wallet?.balance.status==="confirmed"&&!amountsHidden&&money.length<=16} variant="display" color="onSolid" textStyle={styles.rollingAmount} style={[styles.balanceValue,styles.rollingRow]} lead={prefix?<Text variant="heading" color="onSolid" style={styles.currency}>{prefix}</Text>:null}><Text variant="display" color="onSolid" tabular adjustsFontSizeToFit numberOfLines={1} style={[styles.amount,styles.balanceValue]}>{/* Keep the existing 40pt amount line; the type control shares it. */}{prefix?<Text variant="heading" color="onSolid" style={styles.currency}>{prefix}</Text>:null}{money.slice(prefix.length)}</Text></AnimatedAmount><HomeSpaceSwitcher compact guideEnabled={guideEnabled}/></View>
      {/* Status and freshness share one line, so the card stays compact. */}
      {/* No balance yet (or an old one): one tap to type it in, instead of a bare "—". */}
      {prompt?.kind === "add" ? <Pressable testID="balance-prompt" accessibilityRole="button" accessibilityLabel={wallet ? t.balancePromptFor(t.balancePrompt[prompt.kind],wallet.name) : t.balancePrompt[prompt.kind]} accessibilityHint={t.balancePromptHint} onPress={openPrompt} style={({pressed})=>[styles.prompt,pressed&&styles.promptPressed]}><Feather name="plus-circle" size={16} color={colors.onAmber}/><Text variant="bodyStrong" color="onAmber">{t.balancePrompt[prompt.kind]}</Text></Pressable>
        : <View style={styles.statusLine}>{wallet?.balance.status === "confirmed" ? null : <Text variant="caption" color="onSolid">{wallet ? STATUS_LABEL[wallet.balance.status] : fallback ? t.singleSnapshot : t.noWalletBalance}</Text>}<Text variant="caption" color="onSolid" style={styles.updatedAt}>{asOf ? t.lastUpdated(formatDateTime(asOf)) : t.freshnessUnavailable}</Text>{prompt?.kind === "update" ? <Pressable testID="balance-prompt" accessibilityRole="button" accessibilityLabel={wallet ? t.balancePromptFor(t.balancePrompt[prompt.kind],wallet.name) : t.balancePrompt[prompt.kind]} onPress={openPrompt} hitSlop={{top:10,bottom:10}}><Text variant="caption" color="onSolid" style={styles.promptLink}>{t.balancePrompt[prompt.kind]}</Text></Pressable> : null}</View>}
      {wallet ? <BalanceTrend wallet={wallet} hidden={amountsHidden}/> : null}
      {/* Pay and Request appear only where they are switched on for this account. */}
      <View style={styles.actions}>{payOn?<><Pressable accessibilityRole="button" accessibilityLabel={t.pay} onPress={()=>router.push(assistedOn?"/pay-new":"/pay-sheet")} style={({pressed})=>[styles.pill,styles.split,styles.pay,pressed&&styles.payPressed]}><Text variant="bodyStrong" color="onAmber">{t.pay}</Text><Feather name="arrow-up-right" size={18} color={colors.onAmber}/></Pressable>{requestsOn?<Pressable accessibilityRole="button" accessibilityLabel={t.requestPayment} onPress={()=>router.push("/request-new")} style={({pressed})=>[styles.pill,styles.split,pressed&&styles.pressed]}><Text variant="bodyStrong" color="onSolid">{t.request}</Text><Feather name="arrow-down-left" size={18} color={colors.onSolid}/></Pressable>:null}{hideAdd?(requestsOn?null:<View style={{flex:1}}/>):addButton(true)}</>:hideAdd?<View style={{flex:1}}/>:addButton(false)}{corner}</View>
    </View>
    </GuideAnchor>
    {!wallet && fallback?.pendingCount ? <Text variant="caption" color="attention">{pendingNote(fallback,amountsHidden)}</Text> : null}
  </View>;
}
const useStyles=makeStyles(c=>StyleSheet.create({
  controls:{alignItems:"center",justifyContent:"center",height:20},
  updatedAt:{fontSize:12,lineHeight:16,opacity:0.85},
  currency:{lineHeight:40},
  amount:{fontSize:32,lineHeight:40,letterSpacing:-0.8,paddingHorizontal:4},
  // While rolling, each digit is its own text: the side padding belongs to the row, not to every digit.
  rollingAmount:{fontSize:32,lineHeight:40,letterSpacing:-0.8},rollingRow:{paddingHorizontal:4},
  balanceLine:{flexDirection:"row",alignItems:"center",minHeight:40},balanceValue:{flex:1,minWidth:0},
  prompt:{alignSelf:"flex-start",minHeight:40,flexDirection:"row",alignItems:"center",gap:6,paddingHorizontal:14,borderRadius:999,backgroundColor:c.brandAmber},promptPressed:{opacity:0.85},promptLink:{fontSize:12,lineHeight:16,textDecorationLine:"underline",fontWeight:"600"},
  statusLine:{flexDirection:"row",flexWrap:"wrap",alignItems:"center",columnGap:8,paddingHorizontal:4},
  dots:{flexDirection:"row",alignItems:"center",justifyContent:"center",gap:5,minWidth:44,height:20,paddingHorizontal:4},dot:{width:6,height:6,borderRadius:3,backgroundColor:c.borderStrong},activeDot:{width:18,backgroundColor:c.accent},
  defaultButton:{flexDirection:"row",alignItems:"center",gap:4,minHeight:44,paddingHorizontal:3},
  card:{paddingHorizontal:12,paddingTop:6,paddingBottom:12,borderRadius:22,borderCurve:"continuous",overflow:"hidden",gap:2,backgroundColor:c.homeGradientStart},cardTop:{flexDirection:"row",alignItems:"center",gap:8,paddingLeft:4},name:{flex:1,minHeight:44,flexDirection:"row",alignItems:"center",gap:2},eye:{width:44,height:44,alignItems:"center",justifyContent:"center",marginRight:-6},
  pay:{backgroundColor:c.brandAmber,borderColor:c.brandAmber},payPressed:{backgroundColor:c.brandAmberPressed,borderColor:c.brandAmberPressed},
  actions:{flexDirection:"row",alignItems:"center",gap:8,marginTop:8},pill:{minHeight:44,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:8,paddingHorizontal:16,borderRadius:999,borderWidth:1,borderColor:"rgba(255,255,255,0.22)",backgroundColor:"rgba(255,255,255,0.12)"},split:{flex:1,justifyContent:"space-between"},round:{width:44,paddingHorizontal:0},pressed:{backgroundColor:"rgba(255,255,255,0.22)"}
}));
