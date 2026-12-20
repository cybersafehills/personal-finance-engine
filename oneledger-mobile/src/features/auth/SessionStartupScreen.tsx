import { ActivityIndicator, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button, Text } from "@/components/ds";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { space } from "@/theme/tokens";
import { useMessages } from "@/i18n/messages";
import { LaunchScreen } from "@/components/brand/LaunchScreen";

/** No account data or navigation is exposed until session restoration succeeds. */
export function SessionStartupScreen({ error, onRetry }: { error: string | null; onRetry(): void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const t = useMessages().account.session;
  // Opening normally is the black logo screen, continuous with the native splash.
  if (!error) return <LaunchScreen label={t.opening} />;
  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.message}>
          <Text variant="heading" accessibilityRole="header">
            {error ? t.openFailed : t.opening}
          </Text>
          {error ? (
            <>
              <Text color="textSecondary" accessibilityRole="alert">{error}</Text>
              <Button label={t.tryAgain} onPress={onRetry} fullWidth />
            </>
          ) : (
            <ActivityIndicator color={colors.accent} accessibilityLabel={t.restoring} />
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { flexGrow: 1, justifyContent: "center", padding: space[4] },
  message: { width: "100%", maxWidth: 480, alignSelf: "center", gap: space[4] },
}));
