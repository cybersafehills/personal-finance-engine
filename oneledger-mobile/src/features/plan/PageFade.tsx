import { StyleSheet, View } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

export const PAGE_FADE = 56;

/** Lets what scrolls underneath fade into the page colour just above the pinned prices. */
export function PageFade({ color }: { color: string }) {
  return <View testID="paywall-fade" pointerEvents="none" style={styles.fade}>
    <Svg width="100%" height={PAGE_FADE}>
      <Defs><LinearGradient id="pageFade" x1="0" y1="0" x2="0" y2="1">
        <Stop offset="0" stopColor={color} stopOpacity={0}/>
        <Stop offset="1" stopColor={color} stopOpacity={1}/>
      </LinearGradient></Defs>
      <Rect x="0" y="0" width="100%" height={PAGE_FADE} fill="url(#pageFade)"/>
    </Svg>
  </View>;
}
const styles = StyleSheet.create({ fade: { position: "absolute", left: 0, right: 0, bottom: 0, height: PAGE_FADE } });
