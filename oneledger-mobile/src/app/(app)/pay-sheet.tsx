import { router } from "expo-router";
import { useCallback } from "react";
import { View } from "react-native";

import { fetchPayConfig } from "@/api/mobile-api";
import { PayLauncher } from "@/components/shell/PayLauncher";
import { Button, Text } from "@/components/ds";
import { getPayConfigForDisplay, payConfigGeneration, rememberPayConfig } from "@/features/pay/config-cache";
import { useQuery } from "@/hooks/useQuery";
import { useSessionUserId } from "@/features/auth/SessionProvider";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { useTheme } from "@/theme/ThemeProvider";
import { useMessages } from "@/i18n/messages";

// The centre Pay button's sheet: a route presented as a native form sheet (see
// (app)/_layout.tsx) with the platform's grabber and drag-to-dismiss. It draws at
// once from the config the tab shell already read; a request only happens in the
// unlikely case that cache is empty.
export default function PaySheet() {
  const { colors } = useTheme();
  const m = useMessages().pay;
  const userId = useSessionUserId();
  const { activeId } = useActiveSpace();
  const generation = payConfigGeneration();
  const load = useCallback(async () => rememberPayConfig(await fetchPayConfig(), generation), [generation]);
  const { loading, refresh } = useQuery(load, { cacheKey: `pay-sheet-${userId}:${activeId}:${generation}`, refreshIntervalMs: 60_000 });
  const config = getPayConfigForDisplay();

  const close = useCallback(() => router.back(), []);

  if (!config) {
    return (
      <View style={{ backgroundColor: colors.surface, padding: 16 }}>
        <Text variant="label" color="textMuted" accessibilityRole="alert">
          {loading ? m.common.loading : m.failure("error", "Could not load payments. Check your connection and try again.", "payments")}
        </Text>
        {!loading && <Button label={m.common.tryAgain} onPress={refresh} />}
      </View>
    );
  }
  return <PayLauncher config={config} onClose={close} />;
}
