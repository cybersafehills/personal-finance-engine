import { View } from "react-native";

import { LogoChoice } from "@/components/brand/LogoChoice";
import { Text } from "@/components/ds";
import { space } from "@/theme/tokens";

import { BANK_CHOICES, walletLogo } from "../../../../web/shared/institutions";

/**
 * Pick your bank by its logo when adding a bank account. It only fills in the
 * name, which stays editable and is what is saved.
 */
export function BankPicker({ name, onPick }: { name: string; onPick(name: string): void }) {
  const picked = walletLogo("bank", name);
  return (
    <View style={{ gap: space[1] }}>
      <Text variant="label" color="textSecondary">Your bank</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
        {BANK_CHOICES.map((b) => <LogoChoice key={b.key} logo={b.key} name={b.name} selected={picked === b.key} onPress={() => onPick(b.name)} />)}
      </View>
      <Text variant="caption" color="textMuted">Not listed? Type its name instead.</Text>
    </View>
  );
}
