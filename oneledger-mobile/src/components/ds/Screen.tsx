import { GuideScrollView } from "@/features/guides/GuideScrollView";
import { HeaderHeightContext } from "expo-router/react-navigation";
import { useContext, useState, type ReactNode } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  type StyleProp,
  View,
  type ViewStyle,
} from "react-native";
import { SafeAreaInsetsContext, SafeAreaView, type Edge } from "react-native-safe-area-context";

import { useChromeScroll } from "@/components/shell/useChromeScroll";
import { useNavigationChrome } from "@/components/shell/NavigationChromeContext";
import { useDockClearance } from "@/components/shell/dockClearance";
import { space } from "@/theme/tokens";
import { makeStyles } from "@/theme/ThemeProvider";
import { keyboardBehavior } from "@/lib/keyboard";

import { PinnedFooter } from "./PinnedFooter";

/**
 * Standard screen frame: safe area, scrolling, keyboard avoidance, the
 * page gutter, and a readable max width on tablets / the web preview.
 */
export function Screen({
  children,
  centered = false,
  edges = ["left", "right", "bottom"],
  contentStyle,
  footer,
  backgroundColor,
}: {
  children: ReactNode;
  /** Vertically centre the content (sign-in style screens). */
  centered?: boolean;
  /**
   * Safe-area edges to pad. Defaults to everything but the top: pushed screens sit
   * under the native navigation header, which owns the top inset. Screens with no
   * header (sign-in, the connect modal) pass `["top", ...]`.
   */
  edges?: readonly Edge[];
  contentStyle?: StyleProp<ViewStyle>;
  /** Actions floating over the foot of the page, beside Pay. Use `<Button size="pinned">`, the main one last. */
  footer?: ReactNode;
  /** Local surface treatment, e.g. grouped settings. Defaults to the app canvas. */
  backgroundColor?: string;
}) {
  const styles = useStyles();
  const onScroll=useChromeScroll();
  const {onTabs}=useNavigationChrome();
  const dock=useDockClearance();
  const bottom=useContext(SafeAreaInsetsContext)?.bottom ?? 0;
  const [footerHeight,setFooterHeight]=useState(0);
  // The page itself runs to the foot of the screen, behind Pay and any pinned action;
  // only its last lines are kept clear of the home indicator.
  const runsToEdge=!onTabs && !centered && edges.includes("bottom");
  const clear=runsToEdge ? bottom : 0;
  const header=useContext(HeaderHeightContext) ?? 0;
  return (
    <SafeAreaView style={[styles.safe, backgroundColor ? { backgroundColor } : undefined]} edges={onTabs || runsToEdge ? edges.filter(edge => edge !== "bottom") : edges}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={keyboardBehavior}
        // The frame starts below the native header, which the padding does not know about:
        // without this the keyboard covers that much of a pinned action (on Android, of the page).
        keyboardVerticalOffset={footer || Platform.OS === "android" ? header : 0}
      >
        {/* Inside the part that shrinks for the keyboard, so a pinned action rises with it. */}
        <View style={styles.flex}>
          <GuideScrollView
            onScroll={onScroll}
            scrollEventThrottle={32}
            keyboardShouldPersistTaps="handled"
            // Drag the form down to put the keyboard away (a number pad has no Return key).
            keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
            contentContainerStyle={[styles.content, centered && styles.centered, contentStyle,onTabs ? { paddingBottom: dock + space[3] } : { paddingBottom: footer ? footerHeight + space[4] : centered ? space[8] : 96 + clear }]}
          >
            {children}
          </GuideScrollView>
          {footer ? <PinnedFooter onHeight={setFooterHeight}>{footer}</PinnedFooter> : null}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  content: {
    paddingHorizontal: space[4],
    paddingVertical: space[3],
    gap: space[3],
    width: "100%",
    maxWidth: 480,
    alignSelf: "center",
  },
  centered: { flexGrow: 1, justifyContent: "center" },
}));
