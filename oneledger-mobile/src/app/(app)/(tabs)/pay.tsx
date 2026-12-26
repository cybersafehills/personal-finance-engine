import { router, usePathname } from "expo-router";
import { useEffect } from "react";

import { Screen, Text } from "@/components/ds";
import { useNavigationChrome } from "@/components/shell/NavigationChromeContext";
import { MinimalPay } from "@/features/app-experience/MinimalPay";
import { useMinimalMode } from "@/features/app-experience/MinimalTheme";
import { useMessages } from "@/i18n/messages";

// Pay as a destination: Minimal mode's start screen (features/app-experience).
// Classic has no such page: an "Open Pay" link there opens what its own Pay button opens,
// over Home, so Minimal's page never shows in Classic. Reaching this never changes the
// saved App Experience.
export default function PayTab() {
  return useMinimalMode() ? <MinimalPay /> : <ClassicPay />;
}

function ClassicPay() {
  const { payOn, assistedOn, configLoaded } = useNavigationChrome();
  const loading = useMessages().common.loading;
  // By address, not useFocusEffect: leaving for Home and Pay at once skips the "left this page"
  // signal on the phone, so a second link found the page thinking it had never been left.
  const here = usePathname() === "/pay";
  useEffect(() => {
    if (!here || !configLoaded) return;
    // Home first, so Back from Pay goes there and not to this page again.
    router.navigate("/");
    if (payOn) router.push(assistedOn ? "/pay-new" : "/pay-sheet");
  }, [here, configLoaded, payOn, assistedOn]);
  return <Screen edges={["left", "right"]}><Text variant="label" color="textMuted">{loading}</Text></Screen>;
}
