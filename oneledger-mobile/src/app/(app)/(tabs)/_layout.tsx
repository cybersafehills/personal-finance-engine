import { useMessages } from "@/i18n/messages";
import Feather from "@expo/vector-icons/Feather";
import { Tabs } from "expo-router";

import { TabHeader, type TabPage } from "@/components/shell/TabHeader";
import { fonts } from "@/theme/typography";
import { useTheme } from "@/theme/ThemeProvider";

type IconName = React.ComponentProps<typeof Feather>["name"];

const icon = (name: IconName) => {
  // Coloured from our own tokens (matching the tab bar's tint settings)
  // rather than the navigator's loosely-typed colour value.
  function TabIcon({ focused }: { focused: boolean }) {
    const { colors } = useTheme();
    return (
      <Feather
        name={name}
        size={20}
        color={focused ? colors.accent : colors.textMuted}
      />
    );
  }
  return TabIcon;
};

export default function TabsLayout() {
  const { colors } = useTheme();
  const t = useMessages().activity.nav;
  return (
    <Tabs
      // The dock floats above the screens and reserves no space, so content scrolls behind its glass.
      tabBar={() => null}
      screenOptions={{
        headerShown: true,
        // The same bar on every tab; only its name and one action change.
        header: ({ route }) => <TabHeader page={route.name as TabPage} />,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarLabelStyle: { fontFamily: fonts.medium, fontSize: 11 },
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.borderSubtle,
        },
        sceneStyle: { backgroundColor: colors.background },
      }}
    >
      <Tabs.Screen name="index" options={{ title: t.home, tabBarIcon: icon("home") }} />
      <Tabs.Screen
        name="transactions"
        options={{ title: t.transactions, tabBarIcon: icon("list") }}
      />
      <Tabs.Screen name="pay" options={{title:t.pay,href:null}}/>
      {/* Inbox is opened from the header icon (as on the web), not the bar. Hidden with
          tabBarButton, not href: null: with href: null the router bounced /inbox straight
          back to Home on Android (the screen never rendered). MotionTabBar draws its own
          fixed tabs, so this only matters for any default bar. */}
      <Tabs.Screen name="inbox" options={{ title: t.inbox, tabBarButton: () => null }} />
      <Tabs.Screen name="plan" options={{ title: t.plan, tabBarIcon: icon("target") }} />
      <Tabs.Screen name="more" options={{ title: t.more, tabBarIcon: icon("grid") }} />
    </Tabs>
  );
}
