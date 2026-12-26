import { SeePlans } from "@/features/plan/ActionProblem";
import { getMessages, useMessages } from "@/i18n/messages";
import { router } from "expo-router";
import { useCallback,useState } from "react";
import { GuideAnchor } from "@/features/guides/GuideAnchor";
import { KeyboardAvoidingView,Modal,Platform,Pressable,ScrollView,View } from "react-native";
import { fetchInsights } from "@/api/mobile-api";
import { Button,Text,TextField } from "@/components/ds";
import { useQuery } from "@/hooks/useQuery";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { useTheme } from "@/theme/ThemeProvider";
import { dayNumber, kigaliDateKey, monthShort } from "@/lib/kigali-time";
import type { SupportedCurrency } from "@/lib/money";
import { currencyBlock } from "./live-data";
import { HomeSection } from "./HomeCards";
import { TrendChart } from "./Charts";
import { fillTrendWindow,trendWindow,type TrendRange } from "./trend-range";

/** "1 Jun 2026" from an instant, in Kigali time. */
function dayLabel(iso:string){const [y,m,d]=kigaliDateKey(iso).split("-").map(Number);return `${dayNumber(d)} ${monthShort(m-1)} ${y}`;}

export function HomeTrends({currency,scope,nowIso,day}:{currency:SupportedCurrency;scope:string;nowIso:string;day:string}){
 const now=new Date(nowIso);
 const t=useMessages().activity.home;
 const {activeId}=useActiveSpace();const {colors}=useTheme();
 const [range,setRange]=useState<TrendRange>({kind:"months",months:6}),[open,setOpen]=useState(false),[from,setFrom]=useState(kigaliDateKey(new Date(now.getTime()-30*86400000).toISOString())),[to,setTo]=useState(kigaliDateKey(now.toISOString())),[error,setError]=useState<string|null>(null);
 const window=trendWindow(range,now);const key=JSON.stringify([activeId,day,range]);
 const load=useCallback(async()=>{
  if(!activeId||!day)throw new Error(getMessages().activity.home.selectSpace);
  const selected=trendWindow(range,new Date());
  return {key:JSON.stringify([activeId,day,range]),window:selected,result:await fetchInsights(range.kind==="custom"?{...selected,custom:true}:selected)};
 },[activeId,range,day]);
 const query=useQuery(load,{refreshIntervalMs:60000});const data=query.data?.key===key?query.data:null;
 const block=currencyBlock(data?.result,currency);const points=data?.result.ok&&block?.trend?fillTrendWindow(block.trend,data.window):[];
 function apply(){try{const next:TrendRange={kind:"custom",from,to};trendWindow(next,now);setRange(next);setOpen(false);setError(null);}catch(e){setError(e instanceof Error?e.message:t.checkDates);}}
 const action=<Pressable accessibilityRole="button" accessibilityLabel={t.chooseRange} onPress={()=>{setError(null);setOpen(true);}} style={{minHeight:44,paddingHorizontal:5,justifyContent:"center"}}><Text variant="caption" color="accent">{window.label} ⌄</Text></Pressable>;
 return <><HomeSection guideId="home-trends" title={t.trendsTitle} subtitle={t.trendsSubtitle(currency)} collapsible pinScope={scope} sectionId="trends" action={action} dense>
  {data?.result.ok?<TrendChart points={points} currency={currency} granularity={data.window.granularity}/>:<Text variant="caption" color="textMuted">{data&&!data.result.ok?data.result.message:query.error??t.loadingTrend}</Text>}
  {data&&!data.result.ok&&data.result.plan?<SeePlans/>:null}
  <Text variant="caption" color="textMuted" style={{fontSize:12,lineHeight:16}}>{dayLabel(window.from)} – {dayLabel(new Date(Date.parse(window.to)-1).toISOString())}</Text>
  <GuideAnchor id="home-cash-flow"><Button label={t.seeCashFlow} variant="secondary" fullWidth onPress={()=>router.push({pathname:"/cash-flow",params:{currency}})}/></GuideAnchor>
 </HomeSection>
 <Modal transparent visible={open} animationType="fade" onRequestClose={()=>setOpen(false)}><View style={{flex:1,backgroundColor:"rgba(0,0,0,.4)",justifyContent:"center",padding:20}}><KeyboardAvoidingView behavior={Platform.OS==="ios"?"padding":"height"} style={{maxHeight:"90%"}}><ScrollView keyboardShouldPersistTaps="handled" style={{backgroundColor:colors.surface,borderRadius:18}} contentContainerStyle={{padding:18,gap:10}} accessibilityViewIsModal><Text variant="heading">{t.trendRange}</Text><View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>{[1,3,6,12].map(months=><Button key={months} label={t.months(months)} size="sm" variant="secondary" onPress={()=>{setRange({kind:"months",months:months as 1|3|6|12});setOpen(false);}}/>)}</View><Text variant="caption" color="textMuted">{t.orChooseDates}</Text><TextField label={t.fromDate} placeholder={t.datePlaceholder} value={from} onChangeText={setFrom} autoCapitalize="none"/><TextField label={t.toDate} placeholder={t.datePlaceholder} value={to} onChangeText={setTo} autoCapitalize="none"/>{error?<Text color="attention">{error}</Text>:null}<Button label={t.applyDates} onPress={apply}/><Button label={t.closeRange} variant="ghost" onPress={()=>setOpen(false)}/></ScrollView></KeyboardAvoidingView></View></Modal></>;
}
