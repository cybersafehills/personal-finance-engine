import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Pressable } from "react-native";

import { useMessages } from "@/i18n/messages";
import { MIN_TOUCH_TARGET } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";

/** A star: solid when pinned, so the state does not rest on colour alone. */
export function PinButton({ name, pinned, onPress }: { name: string; pinned: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  const t = useMessages().spaces.banks;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={pinned ? t.unpin(name) : t.pin(name)}
      accessibilityState={{ selected: pinned }}
      onPress={onPress}
      style={{ width: MIN_TOUCH_TARGET, height: MIN_TOUCH_TARGET, alignItems: "center", justifyContent: "center" }}
    >
      <MaterialCommunityIcons name={pinned ? "star" : "star-outline"} size={24} color={pinned ? colors.accent : colors.textMuted} />
    </Pressable>
  );
}
