import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";

import { fetchPayConfig } from "@/api/mobile-api";
import { PayLauncher } from "@/components/shell/PayLauncher";
import { Text } from "@/components/ds";
import { getPayConfigCache, payConfigGeneration, rememberPayConfig } from "@/features/pay/config-cache";
import type { PayConfig } from "@/features/pay/types";
import { useTheme } from "@/theme/ThemeProvider";
import { useMessages } from "@/i18n/messages";

// The centre Pay button's sheet: a route presented as a native form sheet (see
// (app)/_layout.tsx) with the platform's grabber and drag-to-dismiss. It draws at
// once from the config the tab shell already read; a request only happens in the
// unlikely case that cache is empty.
export default function PaySheet() {
  const { colors } = useTheme();
  const m = useMessages().pay;
  const [config, setConfig] = useState<Partial<PayConfig> | null>(getPayConfigCache);

  useEffect(() => {
    if (config) return;
    let active = true;
    const generation = payConfigGeneration();
    fetchPayConfig()
      .then((result) => {
        const remembered = rememberPayConfig(result, generation);
        const next = remembered.ok ? remembered : {};
        if (active) setConfig(next);
      })
      .catch(() => active && setConfig({}));
    return () => {
      active = false;
    };
  }, [config]);

  const close = useCallback(() => router.back(), []);

  if (!config) {
    return (
      <View style={{ backgroundColor: colors.surface, padding: 16 }}>
        <Text variant="label" color="textMuted" accessibilityRole="alert">
          {m.common.loading}
        </Text>
      </View>
    );
  }
  return <PayLauncher config={config} onClose={close} />;
}
