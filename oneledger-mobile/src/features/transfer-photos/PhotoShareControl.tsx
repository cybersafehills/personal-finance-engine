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
  return (
    <Card style={{ gap: space[2] }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space[3] }}>
        <Text variant="bodyStrong" style={{ flex: 1 }}>
          {SHARE_PHOTO_LABEL}
        </Text>
        <Switch
          accessibilityLabel={SHARE_PHOTO_LABEL}
          accessibilityHint={SHARE_PHOTO_EFFECT}
          value={value}
          onValueChange={onChange}
          disabled={disabled}
          trackColor={{ true: colors.accent }}
        />
      </View>
      <Text variant="label" color="textSecondary">
        {SHARE_PHOTO_EFFECT}
      </Text>
      <Text variant="caption" color="textMuted">
        It appears with your profile name, only after your provider&apos;s message confirms this payment and they link it to
        their request. You choose when you open the dialer or share the code.
      </Text>
    </Card>
  );
}

/** What was recorded, once the payment has been handed off. */
export function photoShareStatus(share: PhotoShare | null): string | null {
  if (!share || share.shared === null) return null;
  if (share.revoked) return "You stopped sharing your photo on this payment.";
  return share.shared
    ? "You chose to share your profile photo on this payment."
    : "Your profile photo isn't shared on this payment.";
}
