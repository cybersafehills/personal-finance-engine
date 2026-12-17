import Feather from "@expo/vector-icons/Feather";
import { useRef, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { FoldFigure } from "@/components/brand/FoldFigure";
import { CenteredMark } from "@/components/brand/CenteredMark";
import { Button, Text } from "@/components/ds";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { space } from "@/theme/tokens";

const PAGES = [
  { title: "All your money, one clear ledger", text: "See your balances and every transaction in one place." },
  { title: "Less typing for MoMo", text: "Connect your phone, and supported messages can be added without typing." },
  { title: "Know where you stand", text: "Set a budget and see how your month is going." },
] as const;

// The pictures are made-up examples, so screen readers skip them: the title and
// sentence under each one carry the message.
function Art({ index, height }: { index: number; height: number }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const fold = Math.round(Math.min(200, height * 0.52));
  return (
    <View style={[styles.stage, { height }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {index === 0 ? (
        <>
          <View style={styles.hero}>
            <Text variant="caption" color="onSolid" style={styles.heroLabel}>MTN MoMo</Text>
            <Text variant="title" color="onSolid" style={styles.heroAmount}>RWF 482,350</Text>
          </View>
          <View style={styles.pair}>
            <View style={styles.samples}>
              <View style={styles.sample}>
                <Text variant="caption" color="textMuted">Groceries</Text>
                <Text variant="bodyStrong">−18,500</Text>
              </View>
              <View style={styles.sample}>
                <Text variant="caption" color="textMuted">Received</Text>
                <Text variant="bodyStrong" color="moneyPositive">+120,000</Text>
              </View>
            </View>
            <FoldFigure pose="welcome" height={fold} />
          </View>
        </>
      ) : index === 1 ? (
        <>
          <View style={styles.message}>
            <Text variant="caption" color="textMuted">MoMo message</Text>
            <View style={[styles.line, { width: "92%" }]} />
            <View style={[styles.line, { width: "62%" }]} />
          </View>
          <View style={styles.centre}>
            <FoldFigure pose="guide" height={fold} />
          </View>
          <View style={[styles.sample, styles.recorded]}>
            <Feather name="check" size={18} color={colors.accent} />
            <View style={styles.recordedText}>
              <Text variant="bodyStrong">Aline Uwase</Text>
              <Text variant="caption" color="textMuted">In your ledger</Text>
            </View>
            <Text variant="bodyStrong" color="moneyPositive">+120,000</Text>
          </View>
        </>
      ) : (
        <>
          <View style={styles.budget}>
            <View style={styles.budgetHead}>
              <Text variant="bodyStrong">Monthly budget</Text>
              <Text variant="bodyStrong">67% used</Text>
            </View>
            <View style={styles.track}><View style={styles.used} /></View>
            <Text variant="caption" color="textMuted">RWF 106,000 left</Text>
          </View>
          <View style={styles.centre}>
            <FoldFigure pose="spending-review" height={fold} />
          </View>
        </>
      )}
    </View>
  );
}

/** Three short pages shown before the first sign-in. Swipe, or use Next. */
export function WelcomePages({
  onSignIn,
  onCreateAccount,
}: {
  onSignIn: () => void;
  /** Opens the in-app account creation. */
  onCreateAccount?: () => void;
}) {
  const styles = useStyles();
  const window = useWindowDimensions();
  const width = Math.min(window.width, 480);
  const stageHeight = Math.round(Math.max(300, Math.min(400, window.height * 0.46)));
  const pager = useRef<ScrollViewInstance>(null);
  const [index, setIndex] = useState(0);
  const last = index === PAGES.length - 1;

  const go = (to: number) => {
    setIndex(to);
    pager.current?.scrollTo({ x: to * width, animated: true });
  };
  const settled = (event: NativeSyntheticEvent<NativeScrollEvent>) =>
    setIndex(Math.max(0, Math.min(PAGES.length - 1, Math.round(event.nativeEvent.contentOffset.x / width))));

  return (
    <SafeAreaView style={styles.safe} edges={["top", "left", "right", "bottom"]}>
      <View style={[styles.column, { width }]}>
        <View style={styles.top}>
          <CenteredMark width={52} style={styles.mark} />
          {last ? null : (
            <Pressable accessibilityRole="button" onPress={onSignIn} hitSlop={8} style={styles.skip}>
              <Text variant="bodyStrong" color="accent">Skip</Text>
            </Pressable>
          )}
        </View>
        <ScrollView style={styles.fill} contentContainerStyle={styles.fillContent}>
          <ScrollView
            ref={pager}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={settled}
          >
            {PAGES.map((page, i) => (
              <View
                key={page.title}
                style={{ width }}
                accessibilityElementsHidden={i !== index}
                importantForAccessibility={i === index ? "auto" : "no-hide-descendants"}
              >
                <Art index={i} height={stageHeight} />
                <View style={styles.words}>
                  <Text variant="title" accessibilityRole="header" style={styles.title}>{page.title}</Text>
                  <Text color="textMuted">{page.text}</Text>
                </View>
              </View>
            ))}
          </ScrollView>
        </ScrollView>
        <View style={styles.bottom}>
          <View style={styles.dots} accessible accessibilityLabel={`Page ${index + 1} of ${PAGES.length}`}>
            {PAGES.map((page, i) => <View key={page.title} style={[styles.dot, i === index && styles.dotOn]} />)}
          </View>
          {!last ? (
            <Button label="Next" fullWidth onPress={() => go(index + 1)} />
          ) : onCreateAccount ? (
            <>
              <Button label="Create account" fullWidth onPress={onCreateAccount} />
              <Button label="I already have an account" variant="secondary" fullWidth onPress={onSignIn} />
            </>
          ) : (
            <Button label="I already have an account" fullWidth onPress={onSignIn} />
          )}
        </View>
      </View>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background, alignItems: "center" },
  column: { flex: 1 },
  // The mark sits in the exact middle; Skip floats on the right without pushing it over.
  top: { flexDirection: "row", alignItems: "center", justifyContent: "center", paddingHorizontal: space[6], minHeight: 52 },
  mark: { flex: 1 },
  skip: { position: "absolute", right: space[6], minHeight: 44, minWidth: 48, alignItems: "flex-end", justifyContent: "center" },
  fill: { flex: 1 },
  fillContent: { flexGrow: 1 },
  stage: { backgroundColor: colors.accentBg, borderBottomLeftRadius: 120, borderBottomRightRadius: 120, paddingHorizontal: space[6], paddingTop: space[5], gap: space[3], overflow: "hidden" },
  hero: { backgroundColor: colors.heroStart, borderRadius: 20, padding: space[4], gap: 2 },
  heroLabel: { opacity: 0.85 },
  heroAmount: { fontSize: 30, lineHeight: 36 },
  pair: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space[2] },
  samples: { flex: 1, gap: space[2] },
  sample: { backgroundColor: colors.surface, borderRadius: 16, paddingHorizontal: space[4], paddingVertical: space[2] },
  message: { backgroundColor: colors.surface, borderRadius: 16, padding: space[4], marginRight: space[8], gap: space[2] },
  line: { height: 9, borderRadius: 5, backgroundColor: colors.borderSubtle },
  centre: { alignItems: "center" },
  recorded: { flexDirection: "row", alignItems: "center", gap: space[3], marginHorizontal: space[5] },
  recordedText: { flex: 1 },
  budget: { backgroundColor: colors.surface, borderRadius: 20, padding: space[4], gap: space[2] },
  budgetHead: { flexDirection: "row", justifyContent: "space-between", flexWrap: "wrap", gap: space[2] },
  track: { height: 12, borderRadius: 6, backgroundColor: colors.borderSubtle, overflow: "hidden" },
  used: { width: "67%", height: 12, borderRadius: 6, backgroundColor: colors.accent },
  words: { paddingHorizontal: space[6], paddingTop: space[5], gap: space[2] },
  title: { fontSize: 30, lineHeight: 36 },
  bottom: { paddingHorizontal: space[6], paddingTop: space[3], paddingBottom: space[3], gap: space[3] },
  dots: { flexDirection: "row", gap: space[2], alignItems: "center" },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.borderStrong },
  dotOn: { width: 30, height: 12, borderRadius: 6, backgroundColor: colors.brandLime, borderWidth: 2, borderColor: colors.accent },
}));
