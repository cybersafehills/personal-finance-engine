// Automatic Tracking inside onboarding: first what it does, played on a drawn phone, then the real
// setup (the same screens as More > Automatic Tracking). It is the main step after camp, and either
// page can be skipped; Home then keeps offering it.
import Feather from "@expo/vector-icons/Feather";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import AndroidSetup from "@/app/(app)/connect";
import IphoneSetup from "@/app/(app)/shortcuts";
import { NavigationChromeContext, useNavigationChrome } from "@/components/shell/NavigationChromeContext";
import { Button, Card, Screen, Text } from "@/components/ds";
import { useSessionUserId } from "@/features/auth/SessionProvider";
import { guideDefinitions, RECORDING_STEPS } from "@/features/guides/definitions";
import { recordingScenes } from "@/features/guides/tutorial/recording-scenes";
import { rememberSeen } from "@/features/guides/tutorial/rememberSeen";
import { onIosSetupDone } from "@/features/ios-shortcuts/store";
import { clearNativeActions, pendingNativeAction } from "@/features/native-actions/routes";
import { StepPlayer } from "@/features/quick-action-guides/StepPlayer";
import { TrackingExit } from "@/features/tracking/exit";
import { useTrackingSetup } from "@/features/tracking/useTrackingSetup";
import { useMessages } from "@/i18n";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { space } from "@/theme/tokens";

/** Home's ring is not there yet, so its picture is left for the tutorial opened from Home. */
const SHOWN = RECORDING_STEPS.flatMap((id, i) => (id === "circle" ? [] : [i]));

function TopBar({ title, onBack, right }: { title: string; onBack(): void; right?: ReactNode }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { common } = useMessages();
  return (
    <View style={styles.top}>
      <Pressable accessibilityRole="button" accessibilityLabel={common.back} onPress={onBack} style={styles.back}>
        <Feather name="arrow-left" size={22} color={colors.textPrimary} />
      </Pressable>
      <Text variant="heading" accessibilityRole="header" style={styles.fill}>{title}</Text>
      {right}
    </View>
  );
}

/** What tracking does and what setting it up looks like. */
export function TrackingStep({ busy, problem, onBack, onStart, onSkip }: { busy: boolean; problem: string | null; onBack(): void; onStart(): void; /** Skipped, or nothing left to do. */ onSkip(): void }) {
  const styles = useStyles();
  const m = useMessages();
  const t = m.tutorials.recording;
  const userId = useSessionUserId();
  const { status } = useTrackingSetup();
  const ios = Platform.OS === "ios";
  const steps = useMemo(() => SHOWN.map((i) => (ios ? t.ios : t.android)[i]), [t, ios]);
  const scenes = useMemo(() => { const all = recordingScenes(m, ios); return SHOWN.map((i) => all[i]); }, [m, ios]);
  const leave = (next: () => void) => {
    if (userId) void rememberSeen(userId, guideDefinitions(ios).find((guide) => guide.id === "recording")!);
    next();
  };
  return (
    <SafeAreaView style={styles.screen}>
      <TopBar title={t.journey.title} onBack={onBack} />
      <ScrollView style={styles.fill} contentContainerStyle={styles.body}>
        <Text color="textSecondary">{t.journey.body}</Text>
        <StepPlayer scenes={scenes} steps={steps} words={m.quickActions} />
      </ScrollView>
      <View style={styles.footer}>
        {problem ? <Text variant="label" color="attention" accessibilityRole="alert">{problem}</Text> : null}
        {status === "done" ? <Button label={m.common.continue} fullWidth loading={busy} onPress={() => leave(onSkip)} /> : <>
          <Button label={status === "started" ? t.finish : t.setUp} fullWidth loading={busy} onPress={() => leave(onStart)} />
          <Button label={m.setup.skipForNow} variant="ghost" fullWidth disabled={busy} onPress={() => leave(onSkip)} />
        </>}
      </View>
    </SafeAreaView>
  );
}

/** The real setup. Its own last page leads back into the app, so on iPhone this one takes its place. */
export function TrackingSetupStep({ onBack, onDone }: { onBack(): void; onDone(): void }) {
  const styles = useStyles();
  const m = useMessages();
  const chrome = useNavigationChrome();
  const { status } = useTrackingSetup();
  const ios = Platform.OS === "ios";
  const [finished, setFinished] = useState(false);
  useEffect(() => onIosSetupDone(() => setFinished(true)), []);
  // iOS closed OneLedger during the check: the link that reopened it asked for this very page.
  useEffect(() => { if (pendingNativeAction() === "/shortcuts") clearNativeActions(); }, []);
  // There is no dock under onboarding, so a pinned button sits at the foot of the screen.
  const frame = useMemo(() => ({ ...chrome, onTabs: false, home: false }), [chrome]);
  const over = ios && (finished || status === "done");
  return (
    <NavigationChromeContext.Provider value={frame}>
      <TrackingExit.Provider value={onDone}>
        {ios ? (
          <SafeAreaView style={styles.screen} edges={["top"]}>
            {over ? <Finished onDone={onDone} /> : <>
              <TopBar title={m.connect.tracking.title} onBack={onBack} right={<View style={styles.skip}><Button label={m.setup.skipForNow} variant="ghost" size="sm" onPress={onDone} /></View>} />
              <View style={styles.fill}><IphoneSetup /></View>
            </>}
          </SafeAreaView>
        ) : <AndroidSetup />}
      </TrackingExit.Provider>
    </NavigationChromeContext.Provider>
  );
}

/** Set up, and honest about what is left: only a real message proves it works. */
function Finished({ onDone }: { onDone(): void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const m = useMessages();
  const words = m.connect.iphone;
  return (
    <Screen footer={<Button label={m.common.continue} size="pinned" fullWidth onPress={onDone} />}>
      <View style={styles.finished}>
        <Feather name="check-circle" size={64} color={colors.moneyPositive} />
        <Text variant="title" accessibilityRole="header">{words.allSet}</Text>
        <Text color="textSecondary">{words.completeDetail}</Text>
      </View>
      <Card><Text variant="label" color="textSecondary">{words.nextWillConfirm}</Text></Card>
    </Screen>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  fill: { flex: 1 },
  top: { flexDirection: "row", alignItems: "center", gap: space[1], minHeight: 44, paddingHorizontal: space[2], width: "100%", maxWidth: 480, alignSelf: "center" },
  skip: { alignSelf: "stretch", justifyContent: "center" },
  back: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  body: { paddingHorizontal: space[4], paddingBottom: space[3], gap: space[3], width: "100%", maxWidth: 480, alignSelf: "center" },
  footer: { paddingHorizontal: space[4], paddingTop: space[2], gap: space[1], width: "100%", maxWidth: 480, alignSelf: "center" },
  finished: { gap: space[3], paddingTop: space[6] },
}));
