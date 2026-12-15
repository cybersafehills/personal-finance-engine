import { useEffect, useRef, useState } from "react";
import { Keyboard, StyleSheet, View } from "react-native";

import { BrandLogo } from "@/components/brand/BrandLogo";
import { Text } from "@/components/ds";
import { PressableScale } from "@/components/ds/PressableScale";
import { useSession } from "@/features/auth/SessionProvider";
import { space } from "@/theme/tokens";

import { useLock } from "./LockProvider";
import { makeStyles } from "@/theme/ThemeProvider";

/**
 * Covers the whole app while locked, and (without controls) while the app
 * is in the app switcher so balances never appear in a screenshot preview.
 */
export function LockScreen({ mode }: { mode: "locked" | "cover" }) {
  const styles = useStyles();
  const { unlock, available } = useLock();
  const { signOut } = useSession();
  const [failed, setFailed] = useState(false);
  const prompted = useRef(false);

  // The keyboard has a window of its own, above this one.
  useEffect(() => Keyboard.dismiss(), []);

  useEffect(() => {
    if (mode !== "locked" || prompted.current) return;
    prompted.current = true;
    unlock().then((ok) => setFailed(!ok));
  }, [mode, unlock]);

  return (
    <View style={styles.cover} accessibilityViewIsModal>
      <View style={styles.middle}>
        <BrandLogo variant="horizontal" theme="reverse" height={44} />
        {mode === "locked" ? (
          <>
            <Text variant="title" color="onSolid" accessibilityRole="header" style={styles.title}>
              OneLedger is locked
            </Text>
            <Text color="onSolid" style={styles.hint} accessibilityRole={failed ? "alert" : undefined}>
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
          <PressableScale accessibilityRole="button" onPress={signOut} style={() => [styles.signOut]}>
            <Text variant="bodyStrong" color="onSolid">Sign out</Text>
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
    backgroundColor: colors.brandOlive,
    alignItems: "center",
    paddingHorizontal: space[6],
    paddingVertical: space[8],
    gap: space[6],
  },
  middle: { flex: 1, alignItems: "center", justifyContent: "center", gap: space[3] },
  title: { marginTop: space[6], textAlign: "center" },
  actions: { alignSelf: "stretch", gap: space[2], maxWidth: 360, width: "100%" },
  unlock: { minHeight: 52, borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: colors.brandLime },
  unlockLabel: { color: colors.brandOlive },
  signOut: { minHeight: 48, alignItems: "center", justifyContent: "center" },
  hint: { textAlign: "center", opacity: 0.9 },
}));
