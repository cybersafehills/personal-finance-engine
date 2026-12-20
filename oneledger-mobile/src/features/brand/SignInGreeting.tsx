import { useFocusEffect, usePathname } from "expo-router";
import { useCallback, useEffect, useSyncExternalStore } from "react";
import { View } from "react-native";

import { FoldFigure } from "@/components/brand/FoldFigure";
import { Card, Text } from "@/components/ds";
import { useSession } from "@/features/auth/SessionProvider";
import { DismissButton } from "@/features/banners/DismissButton";
import { useGuides } from "@/features/guides/context";
import { canOfferWelcome } from "@/features/guides/model";
import { useMessages } from "@/i18n/messages";
import { space } from "@/theme/tokens";

import { claimGreeting, endGreeting, getGreeting, noteScreen, subscribeGreeting } from "./signin-greeting";

/** Mounted once in the signed-in layout: drops the greeting if the first screen is not Home. */
export function GreetingScreenWatcher() {
  const pathname = usePathname();
  useEffect(() => {
    noteScreen(pathname);
  }, [pathname]);
  return null;
}

/** "Welcome back" on Home, after an explicit sign-in. Dismissible; blocks nothing. */
export function SignInGreeting() {
  const state = useSyncExternalStore(subscribeGreeting, getGreeting, getGreeting);
  const guides = useGuides();
  const createdAt = useSession().session?.user.created_at;
  const t = useMessages().account.greeting;
  // A brand-new account gets the first-run introduction instead, never both.
  const firstRun = !!guides && (guides.active || (!guides.state.welcomeSeen && canOfferWelcomeNow(createdAt)));
  const ready = !guides || guides.ready;

  useEffect(() => {
    if (state !== "pending" || !ready) return;
    if (firstRun) endGreeting();
    else claimGreeting();
  }, [state, ready, firstRun]);

  // Leaving Home retires it.
  useFocusEffect(
    useCallback(
      () => () => {
        if (getGreeting() === "showing") endGreeting();
      },
      [],
    ),
  );

  if (state !== "showing" || firstRun) return null;
  return (
    <Card style={{ flexDirection: "row", alignItems: "center", gap: space[3], paddingVertical: space[2] }}>
      <FoldFigure pose="welcome" height={72} enter />
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong">{t.body}</Text>
      </View>
      <DismissButton label={t.dismissLabel} onPress={endGreeting} />
    </Card>
  );
}

const canOfferWelcomeNow = (createdAt: string | undefined) => canOfferWelcome(createdAt, Date.now());
