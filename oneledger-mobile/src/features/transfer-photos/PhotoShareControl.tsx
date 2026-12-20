import { Switch, View } from "react-native";

import { Card, Text } from "@/components/ds";
import type { PhotoShare } from "@/features/pay/types";
import { space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { getMessages, useMessages } from "@/i18n";


/** The choice on the payer's review screen. Off unless they turn it on, for this payment only. */
export function PhotoShareControl({ value, onChange, disabled }: { value: boolean; onChange(next: boolean): void; disabled?: boolean }) {
  const { colors } = useTheme();
  const m = useMessages().payExtra;
  return (
    <Card style={{ gap: space[2] }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space[3] }}>
        <Text variant="bodyStrong" style={{ flex: 1 }}>
          {m.sharePhoto}
        </Text>
        <Switch
          accessibilityLabel={m.sharePhoto}
          accessibilityHint={m.sharePhotoEffect}
          value={value}
          onValueChange={onChange}
          disabled={disabled}
          trackColor={{ true: colors.accent }}
        />
      </View>
      <Text variant="label" color="textSecondary">
        {m.sharePhotoEffect}
      </Text>
      <Text variant="caption" color="textMuted">
        {m.sharePhotoWhen}
      </Text>
    </Card>
  );
}

/** What was recorded, once the payment has been handed off. */
export function photoShareStatus(share: PhotoShare | null): string | null {
  if (!share || share.shared === null) return null;
  const m = getMessages().payExtra;
  if (share.revoked) return m.photoStopped;
  return share.shared ? m.photoShared : m.photoNotShared;
}
