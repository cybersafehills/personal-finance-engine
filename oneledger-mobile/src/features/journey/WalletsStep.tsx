// The last page of setup: the wallets the person said they use, each with its balance, so Home
// opens on real numbers. It can be skipped.
import Feather from "@expo/vector-icons/Feather";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button, SkeletonBlock, Text } from "@/components/ds";
import { useWalletSetupData } from "@/features/wallets/setup-data";
import { WalletSetup } from "@/features/wallets/WalletSetup";
import { useMessages } from "@/i18n";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { radii, space } from "@/theme/tokens";
import { keyboardBehavior } from "@/lib/keyboard";

export function WalletsStep({ busy, problem, onBack, onDone, onSeePlans }: {
  busy: boolean;
  problem: string | null;
  onBack(): void;
  /** `unread` when the wallets could not be loaded, so Home can ask again. */
  onDone(unread: boolean): void;
  onSeePlans?(): void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { balance: w, common } = useMessages();
  const { list, extras, failed, message, refresh } = useWalletSetupData();
  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView style={styles.screen} behavior={keyboardBehavior}>
        <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"} contentContainerStyle={styles.body}>
          <Pressable accessibilityRole="button" accessibilityLabel={common.back} disabled={busy} onPress={onBack} style={styles.back}>
            <Feather name="arrow-left" size={22} color={colors.textPrimary} />
          </Pressable>
          <View style={styles.heading}>
            <Text variant="title" accessibilityRole="header">{w.setupTitle}</Text>
            <Text color="textSecondary">{w.setupBody}</Text>
          </View>
          {problem ? <Text color="danger" accessibilityRole="alert">{problem}</Text> : null}
          {list && extras ? (
            <WalletSetup existing={list} said={extras.said} free={extras.free} finish finishing={busy} skipLabel={w.skip} onDone={() => onDone(false)} onSkip={() => onDone(false)} onSeePlans={onSeePlans} />
          ) : failed ? (
            <View style={styles.heading}>
              <Text color="attention">{message ?? w.unavailable}</Text>
              <Button label={w.tryAgain} variant="secondary" fullWidth onPress={refresh} />
              <Button label={w.skip} variant="ghost" fullWidth loading={busy} onPress={() => onDone(true)} />
            </View>
          ) : <SkeletonBlock height={260} radius={radii.card} />}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  body: { padding: space[4], paddingBottom: space[8], gap: space[4], width: "100%", maxWidth: 480, alignSelf: "center" },
  back: { width: 44, height: 44, marginLeft: -space[2], marginBottom: -space[2], alignItems: "center", justifyContent: "center" },
  heading: { gap: space[2] },
}));
