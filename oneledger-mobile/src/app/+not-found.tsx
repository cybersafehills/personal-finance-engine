import { router, Stack } from "expo-router";
import { StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { FoldFigure } from "@/components/brand/FoldFigure";
import { Button, Text } from "@/components/ds";
import { useMessages } from "@/i18n";
import { makeStyles } from "@/theme/ThemeProvider";
import { space } from "@/theme/tokens";

/** A link to a page this version of the app doesn't have: a way Home instead of the router's own error page. */
export default function NotFound() {
  const styles = useStyles();
  const t = useMessages().notFound;
  return (
    <SafeAreaView style={styles.screen}>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={styles.body}>
        <FoldFigure pose="thinking" height={132} />
        <Text variant="title" accessibilityRole="header" style={styles.center}>{t.title}</Text>
        <Text color="textSecondary" style={styles.center}>{t.body}</Text>
      </View>
      <Button label={t.home} fullWidth onPress={() => router.replace("/")} />
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  screen: { flex: 1, padding: space[6], backgroundColor: colors.background },
  body: { flex: 1, alignItems: "center", justifyContent: "center", gap: space[3] },
  center: { textAlign: "center" },
}));
