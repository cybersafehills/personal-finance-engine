import { useContext, type ReactNode } from "react";
import { useDockClearance } from "@/components/shell/dockClearance";
import { StyleSheet, View } from "react-native";
import { SafeAreaInsetsContext, SafeAreaView, type Edge } from "react-native-safe-area-context";

import { useNavigationChrome } from "@/components/shell/NavigationChromeContext";
import { space } from "@/theme/tokens";
import { makeStyles } from "@/theme/ThemeProvider";

/**
 * Frame for screens whose body is a virtualised list (which must own the
 * scrolling itself): safe area, page gutter and the same max width as
 * `Screen`. Put the FlatList/SectionList inside, with `useListContentStyle`.
 */
export function ListScreen({
  children,
  edges = ["left", "right"],
}: {
  children: ReactNode;
  /** Defaults to no "top": the native header (or the tab app header) owns that inset. */
  edges?: readonly Edge[];
}) {
  const styles = useStyles();
  return (
    <SafeAreaView style={styles.safe} edges={edges}>
      <View style={styles.body}>{children}</View>
    </SafeAreaView>
  );
}

/** The page gutter plus room to scroll clear of what floats over the list: the dock on a tab, Pay elsewhere. */
export function useListContentStyle() {
  const { onTabs } = useNavigationChrome();
  const dock = useDockClearance();
  const bottom = useContext(SafeAreaInsetsContext)?.bottom ?? 0;
  return { paddingHorizontal: space[4], paddingBottom: onTabs ? space[6] + dock : 96 + bottom } as const;
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  body: { flex: 1, width: "100%", maxWidth: 480, alignSelf: "center" },
}));
