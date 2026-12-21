import { Modal, Platform, StyleSheet, View } from "react-native";
import { FullWindowOverlay } from "react-native-screens";

import { LockScreen } from "./LockScreen";

/**
 * Puts the lock above everything. Sheets and dialogs (<Modal>, modal routes) are presented
 * over the app's root view, so a plain view there would leave an open one readable and
 * usable while "locked", and visible in the app switcher.
 */
export function LockOverlay({ mode }: { mode: "locked" | "cover" }) {
  if (Platform.OS === "ios") {
    return (
      <FullWindowOverlay>
        <View style={StyleSheet.absoluteFill}>
          <LockScreen mode={mode} />
        </View>
      </FullWindowOverlay>
    );
  }
  if (Platform.OS === "android" && mode === "locked") {
    // Back must not close it.
    return (
      <Modal visible animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={() => undefined}>
        <LockScreen mode={mode} />
      </Modal>
    );
  }
  return <LockScreen mode={mode} />;
}
