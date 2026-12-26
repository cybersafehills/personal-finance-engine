// Why the button just pressed did not work, shown right beside that button and never at the top of the
// page, where someone who has scrolled down can't see it. When the reason is the Space's plan, the way
// to the plans page is part of the message.
import { router } from "expo-router";
import { useEffect } from "react";
import { Keyboard, StyleSheet, View } from "react-native";

import { Button, Text } from "@/components/ds";
import { useMessages } from "@/i18n";

/** `plan`: the Space's plan is the reason, so upgrading is what helps. */
export type Problem = { message: string; plan?: boolean };

/**
 * Opens the plans on top of this screen, so whatever was typed is still there on the way back.
 * Always there: someone stopped by their plan needs the way on, even before the App Store has
 * answered. The plans page says so itself when nothing can be bought yet.
 */
export function SeePlans({ fullWidth = false }: { fullWidth?: boolean }) {
  const label = useMessages().paid.locked.seePlans;
  return <Button label={label} variant="accent" fullWidth={fullWidth} onPress={() => router.push("/plan-billing")} />;
}

export function ActionProblem({ problem }: { problem: Problem | null | undefined }) {
  // The way to the plans must not open underneath the keyboard.
  const plan = !!problem?.plan;
  useEffect(() => { if (plan) Keyboard.dismiss(); }, [plan]);
  if (!problem) return null;
  return (
    <View style={styles.box}>
      <Text variant="label" color="attention" accessibilityRole="alert" accessibilityLiveRegion="polite">{problem.message}</Text>
      {problem.plan ? <SeePlans fullWidth /> : null}
    </View>
  );
}

const styles = StyleSheet.create({ box: { gap: 8 } });
