import { useEffect, useRef, useState } from "react";
import { Alert, Keyboard, StyleSheet, View } from "react-native";

import { BrandLogo } from "@/components/brand/BrandLogo";
import { Text } from "@/components/ds";
import { PressableScale } from "@/components/ds/PressableScale";
import { useSession } from "@/features/auth/SessionProvider";
import { space } from "@/theme/tokens";

import { useLock } from "./LockProvider";
import { LaunchPaletteScope, makeStyles } from "@/theme/ThemeProvider";

/**
 * Covers the whole app while locked, and (without controls) while the app
 * is in the app switcher so balances never appear in a screenshot preview.
 *
 * It looks like the launch splash, which is near-black with the white logo in
 * light and dark alike, so opening the app runs splash -> Face ID -> app with no
 * colour jump.
 */
export function LockScreen({ mode }: { mode: "locked" | "cover" }) {
  return <LaunchPaletteScope><LockCover mode={mode} /></LaunchPaletteScope>;
}

function LockCover({ mode }: { mode: "locked" | "cover" }) {
  const styles = useStyles();
  const { unlock, available } = useLock();
  const { signOut } = useSession();
  const [failed, setFailed] = useState(false);

  // Sign out sits under Unlock, where a stray thumb lands, so it is small and asks first.
  const confirmSignOut = () =>
    Alert.alert("Sign out of OneLedger?", "You'll need your email and password to sign back in.", [
      { text: "Cancel", style: "cancel" },
      { text: "Sign out", style: "destructive", onPress: () => void signOut() },
    ]);
  const prompted = useRef(false);

  // The keyboard has a window of its own, above this one.
  useEffect(() => Keyboard.dismiss(), []);

  useEffect(() => {
    if (mode !== "locked" || prompted.current) return;
    prompted.current = true;
    unlock().then((ok) => setFailed(!ok));
  }, [mode, unlock]);

  return (
    <View testID="lock-screen" style={styles.cover} accessibilityViewIsModal>
      <View style={styles.middle}>
        <BrandLogo variant="horizontal" height={44} />
        {mode === "locked" ? (
          <>
            <Text variant="title" color="textPrimary" accessibilityRole="header" style={styles.title}>
              OneLedger is locked
            </Text>
            <Text color="textSecondary" style={styles.hint} accessibilityRole={failed ? "alert" : undefined}>
              {!available
                ? "This phone has no passcode, so it can't unlock OneLedger. Set one in your phone's settings, or sign out and sign in with your password."
                : failed
                ? "Couldn't confirm it's you. Try again."
                : "Locked to keep your money private."}
            </Text>
          </>
        ) : null}
      </View>
      {mode === "locked" ? (
        <View style={styles.actions}>
          <PressableScale
            accessibilityRole="button"
            onPress={() => unlock().then((ok) => setFailed(!ok))}
            style={() => [styles.unlock]}
          >
            <Text variant="bodyStrong" style={styles.unlockLabel}>Unlock</Text>
          </PressableScale>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="Sign out"
            onPress={confirmSignOut}
            hitSlop={4}
            style={() => [styles.signOut]}
          >
            <Text variant="caption" color="textMuted" style={styles.signOutLabel}>Sign out</Text>
          </PressableScale>
        </View>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  cover: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colors.launchBackground,
    alignItems: "center",
    paddingHorizontal: space[6],
    paddingVertical: space[8],
    gap: space[6],
  },
  middle: { flex: 1, alignItems: "center", justifyContent: "center", gap: space[3] },
  title: { marginTop: space[6], textAlign: "center" },
  actions: { alignSelf: "stretch", alignItems: "center", gap: space[6], maxWidth: 360, width: "100%" },
  unlock: { alignSelf: "stretch", minHeight: 52, borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: colors.accentSolid },
  unlockLabel: { color: colors.onSolid },
  // Only as wide as its word, well clear of Unlock: hard to hit by accident, still a 44pt target.
  signOut: { minHeight: 44, paddingHorizontal: space[4], alignItems: "center", justifyContent: "center" },
  signOutLabel: { textDecorationLine: "underline" },
  hint: { textAlign: "center" },
}));
