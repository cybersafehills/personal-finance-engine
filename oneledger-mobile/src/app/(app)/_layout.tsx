import { useMessages } from "@/i18n/messages";
import { GreetingScreenWatcher } from "@/features/brand/SignInGreeting";
import { GuidesProvider } from "@/features/guides/GuidesProvider";
import { PartnerPreviewProvider } from "@/features/partners/PartnerPreviewProvider";
import { ProfileProvider } from "@/features/profile/ProfileProvider";
import { Stack } from "expo-router";
import { NavigationChromeProvider } from "@/components/shell/NavigationChrome";
import { View,Platform } from "react-native";

import { BudgetWidgetSync } from "@/features/budget-widget/BudgetWidgetSync";
import { AfterSetupRoute } from "@/features/onboarding/AfterSetupRoute";
import { ExperienceLaunch } from "@/features/app-experience/ExperienceLaunch";
import { StylePickerGate } from "@/features/app-experience/stylePicker";
import { PushBridge } from "@/features/push/PushBridge";
import { LiveUpdates } from "@/features/realtime/LiveUpdates";
import { fonts } from "@/theme/typography";
import { useTheme } from "@/theme/ThemeProvider";

// Signed-in area: the tab shell, with detail and setup screens pushed on top.
export default function AppLayout() {
  return (
    <ProfileProvider><PartnerPreviewProvider><GuidesProvider><NavigationChromeProvider><View style={{flex:1}}>
      <PushBridge />
      <LiveUpdates />
      <BudgetWidgetSync />
      <GreetingScreenWatcher />
      <AfterSetupRoute />
      <ExperienceLaunch />
      <StylePickerGate />
      <AppStack />
    </View></NavigationChromeProvider></GuidesProvider></PartnerPreviewProvider></ProfileProvider>
  );
}

// Inside NavigationChromeProvider, so headers and page grounds take Minimal's palette when it applies.
function AppStack() {
  const { colors, isDark } = useTheme();
  const t = useMessages().activity.nav;
  return (
      <Stack
        screenOptions={{
          // Pushed screens get a native navigation header: back arrow, title and
          // the platform's own back gesture. The tab shell and the sheets/modals
          // below opt out. A screen's title comes from its ScreenHeader.
          headerShown: true,
          // iOS colours the status bar from the screen, not from <StatusBar>. Without
          // this the time and battery are white on our light pages.
          statusBarStyle: isDark ? "light" : "dark",
          headerStyle: { backgroundColor: colors.background },
          headerShadowVisible: false,
          headerTintColor: colors.accent,
          headerTitleStyle: { fontFamily: fonts.semibold, fontSize: 16, color: colors.textPrimary },
          headerBackButtonDisplayMode: "minimal",
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        {/* Screens whose body has no ScreenHeader get their title here. */}
        <Stack.Screen name="transaction/[id]" options={{ title: t.transaction }} />
        <Stack.Screen name="check-message" options={{ title: t.checkMessage, presentation: "modal" }} />
        <Stack.Screen name="voided-transactions" />
        <Stack.Screen name="cash-flow" options={{ title: t.cashFlow }} />
        <Stack.Screen name="category/[id]" options={{ title: t.chooseCategory }} />
        <Stack.Screen name="shortcuts" options={{ title: t.shortcuts }} />
        <Stack.Screen name="delete-account" options={{ title: t.deleteAccount }} />
        {/* Asked once on a new account; it closes with its own button. */}
        <Stack.Screen name="choose-style" options={{ headerShown: false, gestureEnabled: false, presentation: "fullScreenModal" }} />
        <Stack.Screen name="app-experience" options={{ title: t.appExperience }} />
        <Stack.Screen name="express-favorites" options={{ title: t.expressFavorites }} />
        <Stack.Screen name="accounts" options={{ title: t.accounts }} />
        <Stack.Screen name="phone-numbers" options={{ title: t.phoneNumbers }} />
        <Stack.Screen name="growth-preferences" options={{ title: t.growthPreferences }} />
        <Stack.Screen name="privacy" options={{ title: t.privacy }} />
        <Stack.Screen name="sign-in-security" options={{ title: t.signInSecurity }} />
        <Stack.Screen name="account-sharing" options={{ title: t.accountSharing }} />
        <Stack.Screen name="budget-categories" options={{ title: t.budgetCategories }} />
        <Stack.Screen name="import-statement" options={{ title: t.importStatement }} />
        <Stack.Screen name="plan-billing" options={{ title: t.planBilling, headerShown: false }} />
        <Stack.Screen name="connect" options={{ presentation: "modal", headerShown: false }} />
        {/* The Pay button's launcher: a native bottom sheet (grabber, drag to dismiss, two detents). */}
        <Stack.Screen
          name="pay-sheet"
          options={{
            presentation: "formSheet",
            headerShown: false,
            sheetGrabberVisible: true,
            // One height that fits the content (no drag between two heights: that
            // is where the layout used to tear). Android has no "fit to contents".
            sheetAllowedDetents: Platform.OS === "ios" ? "fitToContents" : [0.75],
            sheetCornerRadius: 20,
            contentStyle: { backgroundColor: colors.surface },
          }}
        />
      </Stack>
  );
}
