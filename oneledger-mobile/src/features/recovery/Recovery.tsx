import { router, type ErrorBoundaryProps } from "expo-router";
import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button, Text } from "@/components/ds";
import { useMessages } from "@/i18n/messages";
import { makeStyles, ThemeProvider } from "@/theme/ThemeProvider";
import { space } from "@/theme/tokens";

import { listenForFatal } from "./fatal";
import { reportError } from "./report-error";

/** Never shows the error itself: its text can hold names or amounts. */
function RecoveryPage({ onRetry, onHome }: { onRetry(): void; onHome?(): void }) {
  const styles = useStyles();
  const t = useMessages().account.recovery;
  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.message}>
          <Text variant="heading" accessibilityRole="header">{t.title}</Text>
          <Text color="textSecondary" accessibilityRole="alert">{t.body}</Text>
          <Button label={t.tryAgain} onPress={onRetry} fullWidth />
          {onHome ? <Button label={t.home} variant="secondary" onPress={onHome} fullWidth /> : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

/** One page failed. The rest of the app, its lock and its navigation stay as they are. */
export function ScreenRecovery({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => reportError(error, "screen"), [error]);
  return <RecoveryPage onRetry={() => void retry()} onHome={() => router.replace("/")} />;
}

/** The app itself failed. Trying again starts it afresh, so the app lock asks again. */
export function AppRecovery({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => reportError(error, "app"), [error]);
  return <ThemeProvider><RecoveryPage onRetry={() => void retry()} /></ThemeProvider>;
}

/** Hands an error from outside React to the boundary above it. Draws nothing. */
export function FatalErrors() {
  const [error, setError] = useState<Error | null>(null);
  useEffect(() => listenForFatal(setError), []);
  if (error) throw error;
  return null;
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { flexGrow: 1, justifyContent: "center", padding: space[4] },
  message: { width: "100%", maxWidth: 480, alignSelf: "center", gap: space[4] },
}));
