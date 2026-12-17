import * as Network from "expo-network";
import { useEffect } from "react";
import { AppState, Platform } from "react-native";

import { flushPushRevocations } from "./push-revocation";

/**
 * Finishes removing this phone's old push registrations: at launch, on return to the app and
 * when the connection comes back. Mounted at the root, because after an offline sign-out
 * nobody is signed in.
 */
export function PushRevocationRetry() {
  useEffect(() => {
    if (Platform.OS === "web") return;
    void flushPushRevocations();
    const app = AppState.addEventListener("change", (state) => {
      if (state === "active") void flushPushRevocations();
    });
    const network = Network.addNetworkStateListener((state) => {
      if (state.isInternetReachable !== false && state.isConnected) void flushPushRevocations();
    });
    return () => {
      app.remove();
      network.remove();
    };
  }, []);
  return null;
}
