import { Pressable } from "react-native";

import { Text } from "@/components/ds";
import { radii, space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";

import type { InstitutionKey } from "../../../../web/shared/institutions";
import { ProviderLogo } from "./ProviderLogo";

/** A logo with its name under it, to tap. `label` is what a screen reader says. */
export function LogoChoice({ logo, name, label = name, selected = false, onPress }: {
  logo: InstitutionKey | null;
  name: string;
  label?: string;
  selected?: boolean;
  onPress(): void;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 84, alignItems: "center", gap: 6, paddingVertical: space[2], paddingHorizontal: 4, borderRadius: radii.control,
        borderWidth: 1.5, borderColor: selected ? colors.accent : "transparent", backgroundColor: pressed ? colors.accentBg : "transparent",
      })}
    >
      <ProviderLogo logo={logo} name={name} size={52} />
      <Text variant="caption" color={selected ? "textPrimary" : "textSecondary"} numberOfLines={3} style={{ textAlign: "center" }}>{name}</Text>
    </Pressable>
  );
}
