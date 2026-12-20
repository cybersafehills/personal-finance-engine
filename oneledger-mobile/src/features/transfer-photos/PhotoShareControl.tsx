import { getMessages, useMessages } from "@/i18n/messages";
import { Switch, View } from "react-native";

import { Card, Text } from "@/components/ds";
import type { PhotoShare } from "@/features/pay/types";
import { space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";

export const SHARE_PHOTO_LABEL = "Share my profile photo";
export const SHARE_PHOTO_EFFECT = "The recipient will see your profile photo on this transaction.";

/** The choice on the payer's review screen. Off unless they turn it on, for this payment only. */
export function PhotoShareControl({ value, onChange, disabled }: { value: boolean; onChange(next: boolean): void; disabled?: boolean }) {
  const { colors } = useTheme();
  const t = useMessages().activity.photos;
  return (
    <Card style={{ gap: space[2] }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space[3] }}>
        <Text variant="bodyStrong" style={{ flex: 1 }}>
          {t.shareLabel}
        </Text>
        <Switch
          accessibilityLabel={t.shareLabel}
          accessibilityHint={t.shareEffect}
          value={value}
          onValueChange={onChange}
          disabled={disabled}
          trackColor={{ true: colors.accent }}
        />
      </View>
      <Text variant="label" color="textSecondary">
        {t.shareEffect}
      </Text>
      <Text variant="caption" color="textMuted">
        {t.shareDetail}
      </Text>
    </Card>
  );
}

/** What was recorded, once the payment has been handed off. */
export function photoShareStatus(share: PhotoShare | null): string | null {
  if (!share || share.shared === null) return null;
  const t = getMessages().activity.photos;
  if (share.revoked) return t.revoked;
  return share.shared ? t.shared : t.notShared;
}
