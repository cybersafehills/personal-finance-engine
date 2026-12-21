import { Pressable, View } from "react-native";

import { WalletLogo } from "@/components/brand/ProviderLogo";
import { Text } from "@/components/ds";
import { useMessages } from "@/i18n/messages";
import { MIN_TOUCH_TARGET, radii, space } from "@/theme/tokens";

import type { PairableAccount } from "./pairing";
import { useTheme } from "@/theme/ThemeProvider";

/** Single-choice list of MoMo accounts (a radio group). */
export function AccountPicker({
  accounts,
  selectedId,
  onSelect,
}: {
  accounts: PairableAccount[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const { colors } = useTheme();
  const m = useMessages();
  return (
    <View accessibilityRole="radiogroup" style={{ gap: space[2] }}>
      {accounts.map((account) => {
        const selected = account.id === selectedId;
        return (
          <Pressable
            key={account.id}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            onPress={() => onSelect(account.id)}
            style={{
              minHeight: MIN_TOUCH_TARGET,
              flexDirection: "row",
              alignItems: "center",
              gap: space[3],
              paddingHorizontal: space[3],
              paddingVertical: space[2],
              borderRadius: radii.control,
              borderWidth: selected ? 2 : 1,
              borderColor: selected ? colors.accent : colors.borderStrong,
            }}
          >
            {/* Only MTN MoMo accounts can be paired. */}
            <WalletLogo provider="mtn_momo" name={account.name} size={32} />
            <Text variant="bodyStrong" style={{ flex: 1 }}>{account.name}</Text>
            <Text variant="caption" color={selected ? "accent" : "textMuted"}>
              {selected ? m.connect.account.selected : "MTN MoMo"}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
