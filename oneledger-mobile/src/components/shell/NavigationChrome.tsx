import { GuideAnchor } from "@/features/guides/GuideAnchor";
import { router,usePathname } from "expo-router";
import { useCallback,useEffect,useMemo,useState,type ReactNode } from "react";
import { Keyboard,Platform,StyleSheet,useWindowDimensions,View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated,{FadeOut,ReduceMotion,useAnimatedStyle,useSharedValue,withTiming} from "react-native-reanimated";
import { dockSide,LEAVE_MS,MORPH_EASE,MORPH_MS } from "./dockMorph";
import { fetchPayConfig } from "@/api/mobile-api";
import { useQuery } from "@/hooks/useQuery";
import { getShownPayConfig,rememberPayConfig,setPayConfigScope } from "@/features/pay/config-cache";
import { useSessionUserId } from "@/features/auth/SessionProvider";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { holdHint,resolveHoldTarget } from "@/features/pay/hold-action";
import { useHoldPrefs } from "@/features/pay/hold-store";
import { showPayButton,utilitiesInApp } from "@/features/pay/launcher";
import { loadUtilities } from "@/features/utilities/api";
import { utilityOffer } from "@/features/utilities/model";
import { useWarmMoreFlags } from "@/features/more/flags-cache";
import { NavigationChromeContext,useNavigationChrome } from "./NavigationChromeContext";
import { DOCK_BODY,dockBottomGap,payBottom,PAY_CENTRE_SCALE,PAY_EDGE,PAY_SIZE } from "./dockClearance";
import { isHomePath,isTabPath } from "./useChromeScroll";
import { Text } from "@/components/ds/Text";
import { MotionTabBar } from "./MotionTabBar";
import { MINIMAL_PAY_ROOM,MinimalDock } from "./MinimalDock";
import { MinimalThemeScope, useMinimalMode } from "@/features/app-experience/MinimalTheme";
import { PayTabButton } from "./PayTabButton";
import { useMessages } from "@/i18n/messages";

/**
 * The pages where Pay stays away. Everywhere else it floats, because someone reading a report or a guide
 * may want to pay right then. A new setup, settings or form page belongs on this list.
 */
const NO_PAY_PATHS=[
 // Setup and settings
 "/shortcuts","/capture","/pair","/sync","/integrations","/settings","/profile","/regional-preferences","/appearance","/app-experience","/express-favorites",
 "/pay-button","/security","/sign-in-security","/privacy","/delete-account","/notifications","/growth-preferences","/partner-preferences",
 "/report-settings","/categorization-rules","/budget-categories","/space-members","/create-space","/account-sharing",
 // Forms: Pay would sit on their fields, and their own button is the action
 "/add-transaction","/request-new","/request-pay","/import-statement","/statement-create","/support/new","/ekash","/government","/phone-numbers",
];
/** Choosing a transaction's category is a step inside another task, and a tutorial has its own next step. */
export const payBelongs=(path:string)=>!NO_PAY_PATHS.includes(path)&&!path.startsWith("/category/")&&!path.startsWith("/tutorial/")&&!path.startsWith("/pay/");

/** Screens (and the open keyboard) where neither the dock nor the Pay button shows. */
function chromeHidden(path:string,keyboardHeight:number){
 return keyboardHeight>0||["/pay-sheet","/scan","/connect","/plan-billing"].includes(path)||path.startsWith("/pay-new")||path.startsWith("/pay-again")||path.startsWith("/pay-utility");
}

export function NavigationChromeProvider({children}:{children:ReactNode}){
 const path=usePathname();const home=isHomePath(path),onTabs=isTabPath(path);
 const [scrollState,setScrollState]=useState({path,compact:false}),[keyboardHeight,setKeyboardHeight]=useState(0);
 const compact=scrollState.path===path&&scrollState.compact;
 const setCompact=useCallback((value:boolean)=>setScrollState(old=>old.path===path&&old.compact===value?old:{path,compact:value}),[path]);
 const compactProgress=useSharedValue(0),awayProgress=useSharedValue(onTabs?0:1);
 useEffect(()=>{compactProgress.set(withTiming(compact?1:0,{duration:180,reduceMotion:ReduceMotion.System}));},[compact,compactProgress]);
 useEffect(()=>{awayProgress.set(withTiming(onTabs?0:1,{duration:280,reduceMotion:ReduceMotion.System}));},[onTabs,awayProgress]);
 useEffect(()=>{const show=Keyboard.addListener(Platform.OS==="ios"?"keyboardWillShow":"keyboardDidShow",e=>setKeyboardHeight(e.endCoordinates.height));const hide=Keyboard.addListener(Platform.OS==="ios"?"keyboardWillHide":"keyboardDidHide",()=>setKeyboardHeight(0));return()=>{show.remove();hide.remove();};},[]);
 const userId=useSessionUserId();const {activeId}=useActiveSpace();
 const generation=setPayConfigScope(`${userId??""}:${activeId??""}`);
 const load=useCallback(async()=>rememberPayConfig(await fetchPayConfig(),generation),[generation]);
 useWarmMoreFlags();
 const {data}=useQuery(load,{refreshIntervalMs:60000,cacheKey:`pay-config-${generation}`});const shown=getShownPayConfig();const effective=shown?.config?{ok:true as const,...shown.config} as Extract<Awaited<ReturnType<typeof fetchPayConfig>>,{ok:true}>:null;const payOn=effective?showPayButton(effective):false;const requestsOn=Boolean(effective?.paymentRequests);const assistedOn=Boolean(effective?.assistedPay);
 const payConfig=payOn?effective:null;const configKnown=shown!==null;const configLoaded=configKnown||(data!==null&&data!==undefined);const appExperienceOn=Boolean(effective?.appExperience);
 // Read here so the ways in to Utilities are already right when a page draws. Only a real answer hides them.
 const utilitiesOn=Boolean(effective&&utilitiesInApp(effective));
 const loadOffer=useCallback(async()=>utilitiesOn?utilityOffer(await loadUtilities()):null,[utilitiesOn]);
 const {data:utilities}=useQuery(loadOffer,{refreshIntervalMs:5*60000});
 const payFloating=payOn&&!onTabs&&payBelongs(path)&&!chromeHidden(path,keyboardHeight);
 const value=useMemo(()=>({payFloating,compact,home,onTabs,payOn,requestsOn,assistedOn,payConfig,configLoaded,configKnown,appExperienceOn,utilities,keyboardHeight,compactProgress,awayProgress,setCompact}),[payFloating,compact,home,onTabs,payOn,requestsOn,assistedOn,payConfig,configLoaded,configKnown,appExperienceOn,utilities,keyboardHeight,compactProgress,awayProgress,setCompact]);
 // Minimal mode reads the server's last answer for this person and Space from the context.
 return <NavigationChromeContext.Provider value={value}><MinimalThemeScope>{children}<GlobalNavigation/><GlobalPayButton config={effective}/></MinimalThemeScope></NavigationChromeContext.Provider>;
}
function GlobalPayButton({config}:{config:Awaited<ReturnType<typeof fetchPayConfig>>|null}){
 const path=usePathname();const {width}=useWindowDimensions();const insets=useSafeAreaInsets();
 const {payOn,onTabs,keyboardHeight,compactProgress}=useNavigationChrome();
 const t=useMessages().insights.shell;
 // Minimal: the same button, floating clear above the bar (over Activity) instead of sitting in a dock slot.
 const minimal=useMinimalMode();
 const belongs=payBelongs(path);
 const lift=minimal?dockBottomGap(insets.bottom)+DOCK_BODY+16-payBottom(insets.bottom,0):0;
 const prefs=useHoldPrefs();const ready=config?.ok?config:null;const target=resolveHoldTarget(prefs,ready);
 const keyboard=useSharedValue(0);
 // Switching Classic <-> Minimal: Pay rises over Activity or settles back into its slot, instead of jumping.
 const liftNow=useSharedValue(lift);
 useEffect(()=>{liftNow.set(withTiming(lift,{duration:MORPH_MS,easing:MORPH_EASE,reduceMotion:ReduceMotion.System}));},[lift,liftNow]);
 useEffect(()=>{keyboard.set(withTiming(keyboardHeight,{duration:180,reduceMotion:ReduceMotion.System}));},[keyboard,keyboardHeight]);
 const corner=useSharedValue(onTabs?0:1),shown=useSharedValue(belongs?1:0);
 // Where Pay doesn't belong it fades where it stands, so coming back to a tab doesn't slide it in from the corner.
 useEffect(()=>{if(belongs)corner.set(withTiming(onTabs?0:1,{duration:280,reduceMotion:ReduceMotion.System}));},[belongs,onTabs,corner]);
 useEffect(()=>{shown.set(withTiming(belongs?1:0,{duration:180,reduceMotion:ReduceMotion.System}));},[belongs,shown]);
 // Minimal, scrolling down: the bar shrinks to the left and Pay slides into the room on its right, level with the bar.
 const side=dockSide(insets),besideLeft=width-side-(MINIMAL_PAY_ROOM+PAY_SIZE)/2,besideBottom=dockBottomGap(insets.bottom)+DOCK_BODY-40-PAY_SIZE/2;
 const animated=useAnimatedStyle(()=>{const away=corner.get(),c=compactProgress?.get()??0,m=minimal?c*(1-away):0;const left=(width-PAY_SIZE)/2+(width-insets.right-PAY_EDGE-PAY_SIZE-(width-PAY_SIZE)/2)*away;const bottom=payBottom(insets.bottom,c)+liftNow.get()*(1-away);return {opacity:shown.get(),display:shown.get()<=0?"none":"flex",left:left+(besideLeft-left)*m,bottom:Math.max(keyboard.get()+18,bottom+(besideBottom-bottom)*m),transform:[{scale:(1+(PAY_CENTRE_SCALE-1)*(1-away)*(1-m))*(1-0.06*c*(minimal?0:1))}]};});
 const labelStyle=useAnimatedStyle(()=>({opacity:(1-(compactProgress?.get()??0))*(1-corner.get())}));
 if(!payOn||chromeHidden(path,keyboardHeight))return null;
 return <View pointerEvents={belongs?"box-none":"none"} accessibilityElementsHidden={!belongs} importantForAccessibility={belongs?"auto":"no-hide-descendants"} style={StyleSheet.absoluteFill}><Animated.View testID="global-pay-position" style={[styles.floating,animated]}><GuideAnchor persistent id="pay-launcher"><PayTabButton floating onPress={()=>{Keyboard.dismiss();router.push(ready?.assistedPay?"/pay-new":"/pay-sheet");}} onHold={target?()=>{Keyboard.dismiss();router.push(target);}:undefined} holdMs={prefs.durationMs} hint={holdHint(prefs,ready)}/></GuideAnchor>{onTabs&&!minimal?<Animated.View accessibilityElementsHidden style={[{position:"absolute",top:54,width:48,alignItems:"center"},labelStyle]}><Text variant="caption" color="textPrimary" style={{fontSize:11,lineHeight:14}}>{t.pay}</Text></Animated.View>:null}</Animated.View></View>;
}
const styles=StyleSheet.create({floating:{position:"absolute",width:48,height:48,zIndex:100,elevation:20}});

function GlobalNavigation() {
 const path = usePathname();
 const { keyboardHeight, onTabs, awayProgress } = useNavigationChrome();
 const minimal = useMinimalMode();
 // Only a switch made while the app is open plays the choreography; launching just shows the bar.
 // Known in the same render as the switch, so the arriving bar mounts with its entrance.
 const [shown, setShown] = useState({ minimal, arriving: false });
 if (shown.minimal !== minimal) setShown({ minimal, arriving: true });
 const arriving = shown.minimal !== minimal || shown.arriving;
 useEffect(() => {
   if (!shown.arriving) return;
   const done = setTimeout(() => setShown((s) => ({ ...s, arriving: false })), MORPH_MS + 400);
   return () => clearTimeout(done);
 }, [shown.arriving]);
 const transition = useAnimatedStyle(() => {
   const away = awayProgress?.get() ?? 0;
   return { opacity: 1 - away, transform: [{ translateY: 14 * away }], display: away >= 1 ? "none" : "flex" };
 });
 if (chromeHidden(path, keyboardHeight)) return null;
 return <Animated.View testID="navigation-dock" pointerEvents={onTabs ? "box-none" : "none"} accessibilityElementsHidden={!onTabs} importantForAccessibility={onTabs ? "auto" : "no-hide-descendants"} style={[{position:"absolute",left:0,right:0,bottom:0,zIndex:90}, transition]}><Animated.View key={minimal?"minimal":"classic"} exiting={FadeOut.duration(LEAVE_MS)}>{minimal?<MinimalDock arriving={arriving}/>:<MotionTabBar arriving={arriving}/>}</Animated.View></Animated.View>;
}
