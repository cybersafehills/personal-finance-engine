import type { PayConfig } from "@/features/pay/types";
import type { UtilityOffer } from "@/features/utilities/model";
import { createContext,useContext } from "react";
import type { SharedValue } from "react-native-reanimated";
export type NavigationChromeValue={compact:boolean;home:boolean;onTabs:boolean;payOn:boolean;/** The Pay button is floating over a screen off the tabs. */payFloating?:boolean;requestsOn:boolean;assistedOn:boolean;payConfig:Partial<PayConfig>|null;/** The first Pay config answer has arrived (whatever it said). */configLoaded?:boolean;/** The server has really answered for this person and Space, now or on an earlier launch: a failed request doesn't count. */configKnown?:boolean;/** App Experience switched on by the server for this person. */appExperienceOn?:boolean;/** Which utilities can be paid or hold a saved number; null = not known, so nothing is hidden. */utilities?:UtilityOffer;keyboardHeight:number;compactProgress:SharedValue<number>|null;awayProgress:SharedValue<number>|null;setCompact(value:boolean):void};
export const NavigationChromeContext=createContext<NavigationChromeValue>({compact:false,home:true,onTabs:true,payOn:false,requestsOn:false,assistedOn:false,payConfig:null,keyboardHeight:0,compactProgress:null,awayProgress:null,setCompact:()=>{}});
export const useNavigationChrome=()=>useContext(NavigationChromeContext);
