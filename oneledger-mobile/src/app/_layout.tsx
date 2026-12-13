import { GrowthSession } from "@/features/growth/GrowthSession";
import { config } from "@/lib/config";
import { NavigationTheme } from "@/theme/NavigationTheme";
import { ThemeProvider, useTheme } from "@/theme/ThemeProvider";
import { Geist_400Regular } from "@expo-google-fonts/geist/400Regular";
import { Geist_500Medium } from "@expo-google-fonts/geist/500Medium";
import { Geist_600SemiBold } from "@expo-google-fonts/geist/600SemiBold";
import { Geist_700Bold } from "@expo-google-fonts/geist/700Bold";
import { useFonts } from "expo-font";
import { Stack, router, type Href } from "expo-router";
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { canDispatchAction, clearNativeActions, pendingNativeAction, subscribeNativeActions, takePendingNativeAction } from "@/features/native-actions/routes";

import { SessionProvider, useSession } from "@/features/auth/SessionProvider";
import { SessionStartupScreen } from "@/features/auth/SessionStartupScreen";
import { ActiveSpaceProvider, useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { LockProvider, useLock } from "@/features/lock/LockProvider";
import { LockScreen } from "@/features/lock/LockScreen";
import { OfflineProvider } from "@/offline/OfflineProvider";
import { useWelcomeSeen } from "@/features/welcome/welcome-seen";
import { WelcomeContext } from "@/features/welcome/WelcomeContext";
import { PrivacyProvider } from "@/features/privacy/PrivacyProvider";
import { SetupGateProvider, useSetupGate } from "@/features/onboarding/SetupGate";

// Which screens exist depends on the session:
//   signed out, first time -> welcome
//   signed out            -> sign-in
//   signed in, owes MFA   -> mfa
//   signed in, new account, questions open -> setup
//   signed in             -> (app)
// The lock screen is an overlay rather than a route so the navigation
// state underneath survives a lock/unlock.
function RootNavigator({ fontsReady }: { fontsReady: boolean }) {
  const { colors } = useTheme();
  const { loading, startupError, retrySession, session, mfaRequired } = useSession();
  const lock = useLock();
  const welcome = useWelcomeSeen();
  const setup = useSetupGate();
  const { activeId } = useActiveSpace();
  const startupFailure = startupError ?? lock.startupError ?? null;

  const userId = session?.user.id;
  const previousScope = useRef({ userId, activeId });
  useLayoutEffect(() => {
    const previous = previousScope.current;
    if ((previous.userId && previous.userId !== userId) || (previous.activeId && previous.activeId !== activeId)) {
      clearNativeActions();
    }
    previousScope.current = { userId, activeId };
  }, [userId, activeId]);

  const foreground = useSyncExternalStore(subscribeAppState, isAppForeground, () => false);
  const pending = useSyncExternalStore(subscribeNativeActions, pendingNativeAction, () => null);
  useEffect(() => {
    if (!pending || pending !== pendingNativeAction() || !session || !canDispatchAction({
      foreground: foreground && isAppForeground(),
      ready: fontsReady && !loading && !lock.loading && !startupFailure,
      expiresAt: session.expires_at,
      mfaRequired,
      setupPending: setup.needed || setup.loading,
      locked: lock.locked,
      obscured: lock.obscured,
      hasScope: !!activeId || pending.target.startsWith("/pair?"),
    })) return;
    const target = takePendingNativeAction();
    if (target) router.replace(target as Href);
  }, [fontsReady, loading, lock.loading, startupFailure, session, mfaRequired, setup.needed, setup.loading, lock.locked, lock.obscured, pending, foreground, activeId]);

  function retryStartup() {
    if (startupError) retrySession();
    if (lock.startupError) lock.retryStartup();
  }

  if (!fontsReady) return null;
  if (loading || lock.loading || startupFailure) {
    return <SessionStartupScreen error={startupFailure} onRetry={retryStartup} />;
  }
  if (!session && welcome.seen === null) return null;

  const signedIn = !!session;

  return (
    <WelcomeContext.Provider value={welcome.markSeen}>
      {config.growthOnboarding && !setup.loading ? <GrowthSession userId={session?.user.id ?? null} /> : null}
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Protected guard={signedIn && !mfaRequired && !setup.needed && !setup.loading}>
          <Stack.Screen name="(app)" />
        </Stack.Protected>
        <Stack.Protected guard={signedIn && !mfaRequired && (setup.needed || setup.loading)}>
          <Stack.Screen name="setup" />
        </Stack.Protected>
        <Stack.Protected guard={signedIn && mfaRequired}>
          <Stack.Screen name="mfa" />
        </Stack.Protected>
        <Stack.Protected guard={!signedIn && welcome.seen === false}>
          <Stack.Screen name="welcome" />
        </Stack.Protected>
        <Stack.Protected guard={!signedIn && welcome.seen !== false}>
          <Stack.Screen name="sign-in" />
          <Stack.Screen name="get-started" />
          <Stack.Screen name="sign-up" />
          <Stack.Screen name="verify-email" />
        </Stack.Protected>
      </Stack>
      {signedIn && lock.locked ? (
        <LockScreen mode="locked" />
      ) : signedIn && lock.obscured ? (
        <LockScreen mode="cover" />
      ) : null}
    </WelcomeContext.Provider>
  );
}

function subscribeAppState(onChange: () => void) {
  const subscription = AppState.addEventListener("change", onChange);
  return () => subscription.remove();
}

function isAppForeground() {
  return AppState.currentState === "active";
}

function SetupGateFromSession({ children }: { children: React.ReactNode }) {
  const { session, mfaRequired } = useSession();
  const userId = mfaRequired ? null : session?.user.id ?? null;
  return <SetupGateProvider key={userId ?? "signed-out"} userId={userId}>{children}</SetupGateProvider>;
}

function OfflineFromSession({ children }: { children: React.ReactNode }) {
  const { session } = useSession();
  return <OfflineProvider key={session?.user.id ?? "signed-out"}>{children}</OfflineProvider>;
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Geist_400Regular,
    Geist_500Medium,
    Geist_600SemiBold,
    Geist_700Bold,
  });

  // Render nothing until Geist is ready so text never flashes in a fallback
  // face. On a font error, carry on with the system font rather than block.
  // Providers mount while fonts load, so secure session, app lock, Spaces and
  // the local database initialize in parallel. The navigator still waits for fonts.

  return (
    <ThemeProvider>
      <NavigationTheme>
        <SessionProvider>
          <LockProvider>
            <PrivacyProvider>
              <OfflineFromSession>
                <ActiveSpaceProvider>
                  <SetupGateFromSession>
                    <RootNavigator fontsReady={fontsLoaded || !!fontError} />
                  </SetupGateFromSession>
                </ActiveSpaceProvider>
              </OfflineFromSession>
            </PrivacyProvider>
          </LockProvider>
        </SessionProvider>
      </NavigationTheme>
    </ThemeProvider>
  );
}
