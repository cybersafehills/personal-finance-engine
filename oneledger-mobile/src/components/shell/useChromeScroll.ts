import { useCallback,useRef,useEffect } from "react";
import type { NativeScrollEvent,NativeSyntheticEvent } from "react-native";
import { useNavigationChrome } from "./NavigationChromeContext";

export function scrollChromeMode(anchor:number,y:number):boolean|null {
 // Short pages (Minimal Home) scroll only a little, so a modest move down is enough to shrink.
 if(y<16||y-anchor<-12)return false;
 if(y>32&&y-anchor>12)return true;
 return null;
}
export function useChromeScroll(){
 const {setCompact}=useNavigationChrome();const anchor=useRef(0);
 useEffect(()=>{anchor.current=0;setCompact(false);},[setCompact]);
 return useCallback((event:NativeSyntheticEvent<NativeScrollEvent>)=>{const y=Math.max(0,event.nativeEvent.contentOffset.y);const next=scrollChromeMode(anchor.current,y);if(next!==null){anchor.current=y;setCompact(next);}},[setCompact]);
}
export const isHomePath=(path:string)=>path==="/"||path==="/index";
export const isTabPath=(path:string)=>isHomePath(path)||["/transactions","/more","/plan","/pay","/inbox"].includes(path);
