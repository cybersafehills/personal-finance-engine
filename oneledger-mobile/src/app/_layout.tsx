import { GrowthSession } from "@/features/growth/GrowthSession";
import { config } from "@/lib/config";
import { NavigationTheme } from "@/theme/NavigationTheme";
import { ThemeProvider, useTheme } from "@/theme/ThemeProvider";
import { loadSavedLocale } from "@/i18n";
import { Geist_400Regular } from "@expo-google-fonts/geist/400Regular";
import { Geist_500Medium } from "@expo-google-fonts/geist/500Medium";
import { Geist_600SemiBold } from "@expo-google-fonts/geist/600SemiBold";
import { Geist_700Bold } from "@expo-google-fonts/geist/700Bold";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import { AppleStoreSession } from "@/features/plan/AppleStoreSession";
import { AppleCreditsSession } from "@/features/credits/AppleCreditsSession";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { canDispatchAction, clearNativeActions, pendingNativeAction, subscribeNativeActions } from "@/features/native-actions/routes";
import { useOpenPendingLink } from "@/features/native-actions/useOpenPendingLink";

import { useClosedWidgetWhenSignedOut } from "@/features/budget-widget/useBudgetWidget";
import { SessionProvider, useSession } from "@/features/auth/SessionProvider";
import { SessionStartupScreen } from "@/features/auth/SessionStartupScreen";
import { ActiveSpaceProvider, useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { LockProvider, useLock } from "@/features/lock/LockProvider";
import { LockOverlay } from "@/features/lock/LockOverlay";
import { useLockOnlyWhenSignedIn } from "@/features/lock/useLockOnlyWhenSignedIn";
import { PushRevocationRetry } from "@/features/push/PushRevocationRetry";
import { FirstSync } from "@/offline/FirstSync";
import { OfflineProvider } from "@/offline/OfflineProvider";
import { useWelcomeSeen } from "@/features/welcome/welcome-seen";
import { WelcomeContext } from "@/features/welcome/WelcomeContext";
import { journeyFlow } from "@/features/journey/enabled";
import { AccountScreens } from "@/features/journey/AccountScreens";
import { SessionPrivacyProvider } from "@/features/privacy/SessionPrivacyProvider";
import { hydrateMoreFlags } from "@/features/more/flags-cache";
import { SetupGateProvider, useSetupGate } from "@/features/onboarding/SetupGate";
import { AppUpdatePrompt } from "@/features/app-update/AppUpdatePrompt";
import { AppRecovery, FatalErrors, ScreenRecovery } from "@/features/recovery/Recovery";
import { installFatalRecovery } from "@/features/recovery/fatal";
import { startErrorReports } from "@/features/recovery/report-error";

startErrorReports();
installFatalRecovery();

/** An error in any page shows the recovery page there; one in this layout replaces the whole app with it. */
export const unstable_settings = { screenErrorBoundary: ScreenRecovery };
export { AppRecovery as ErrorBoundary };

// Which screens exist depends on the session:
//   signed out, first time -> welcome
//   signed out            -> sign-in
//   signed in, owes MFA   -> mfa
//   signed in, new account, questions open -> setup
//   signed in             -> (app)
// The lock screen is an overlay rather than a route so the navigation
// state underneath survives a lock/unlock.
function RootNavigator({ fontsReady }: { fontsReady: boolean }) {
  const { colors, isDark } = useTheme();
  const { loading, startupError, retrySession, session, mfaRequired } = useSession();
  const lock = useLock();
  useLockOnlyWhenSignedIn(!loading && !startupError && !session);
  useClosedWidgetWhenSignedOut(!loading && !startupError && !session);
  const welcome = useWelcomeSeen();
  const setup = useSetupGate();
  const { activeId } = useActiveSpace();
  const startupFailure = startupError ?? lock.startupError ?? null;

  // A waiting page belongs to the person and Space it arrived for.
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
  useOpenPendingLink(!!session && canDispatchAction({
    foreground: foreground && isAppForeground(),
    ready: fontsReady && !loading && !lock.loading && !startupFailure,
    expiresAt: session.expires_at,
    mfaRequired,
    setupPending: setup.needed || setup.loading,
    locked: lock.locked,
    obscured: lock.obscured,
    hasScope: !!activeId || !!pending?.startsWith("/pair?"),
  }));

  // The journey keeps the welcome "unseen" while an account is being made, so it is marked
  // here, the first time someone is signed in.
  const journey = journeyFlow();
  const { seen, markSeen } = welcome;
  useEffect(() => {
    if (journey && session && seen === false) markSeen();
  }, [journey, session, seen, markSeen]);
  const [accountAsked, setAccountAsked] = useState(false);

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
  const accountOpen = welcome.seen !== false || accountAsked;
  const legalHeader = {
    headerShown: true,
    title: "",
    headerShadowVisible: false,
    headerBackButtonDisplayMode: "minimal",
    headerStyle: { backgroundColor: colors.background },
    headerTintColor: colors.textPrimary,
  } as const;

  return (
    <WelcomeContext.Provider value={welcome.markSeen}>
      <AccountScreens.Provider value={{ open: accountOpen, ask: () => setAccountAsked(true) }}>
      {session && !mfaRequired ? <AppleStoreSession key={session.user.id} /> : null}
      {session && !mfaRequired ? <AppleCreditsSession key={`credits-${session.user.id}`} userId={session.user.id} /> : null}
      {config.growthOnboarding && !setup.loading ? <GrowthSession /> : null}
      <Stack
        screenOptions={{
          headerShown: false,
          // iOS colours the status bar from the screen, not from <StatusBar>. Without
          // this the time and battery are white on our light pages.
          statusBarStyle: isDark ? "light" : "dark",
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        {/* Legal text is readable in the app, signed in or not. */}
        <Stack.Screen name="privacy-policy" options={legalHeader} />
        <Stack.Screen name="privacy-choices" options={legalHeader} />
        <Stack.Screen name="terms-of-use" options={legalHeader} />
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
        <Stack.Protected guard={!signedIn && accountOpen}>
          <Stack.Screen name="sign-in" />
          <Stack.Screen name="get-started" />
          <Stack.Screen name="sign-up" />
          <Stack.Screen name="verify-email" />
          <Stack.Screen name="reset-password" />
        </Stack.Protected>
      </Stack>
      {signedIn && lock.locked ? (
        <LockOverlay mode="locked" />
      ) : signedIn && lock.obscured ? (
        <LockOverlay mode="cover" />
      ) : null}
      {/* Above everything but the app lock: it waits until the person has unlocked. */}
      <AppUpdatePrompt visible={!(signedIn && (lock.locked || lock.obscured))} quiet={signedIn && (setup.needed || setup.loading)} />
      </AccountScreens.Provider>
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
  const { session, mfaRequired, openedOffline } = useSession();
  const userId = mfaRequired ? null : session?.user.id ?? null;
  return <SetupGateProvider key={userId ?? "signed-out"} userId={userId} offline={openedOffline}>{children}</SetupGateProvider>;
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

  // Read the remembered More/Settings flags while fonts and the session start, so those
  // screens have their full shape on first paint rather than rows arriving one by one.
  useEffect(() => { void hydrateMoreFlags(); }, []);
  // The language chosen earlier on this phone (the phone's own language until then).
  useEffect(() => { void loadSavedLocale(); }, []);

  // Render nothing until Geist is ready so text never flashes in a fallback
  // face. On a font error, carry on with the system font rather than block.
  // Providers mount while fonts load, so secure session, app lock, Spaces and
  // the local database initialize in parallel. The navigator still waits for fonts.

  return (
    <ThemeProvider>
      <FatalErrors />
      <NavigationTheme>
        <PushRevocationRetry />
        <SessionProvider>
          <LockProvider>
            <SessionPrivacyProvider>
              <OfflineFromSession>
                <ActiveSpaceProvider>
                  <FirstSync />
                  <SetupGateFromSession>
                    <RootNavigator fontsReady={fontsLoaded || !!fontError} />
                  </SetupGateFromSession>
                </ActiveSpaceProvider>
              </OfflineFromSession>
            </SessionPrivacyProvider>
          </LockProvider>
        </SessionProvider>
      </NavigationTheme>
    </ThemeProvider>
  );
}
