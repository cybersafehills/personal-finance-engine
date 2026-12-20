import Feather from "@expo/vector-icons/Feather";
import { useRef } from "react";
import { Keyboard, Pressable, StyleSheet } from "react-native";

import { Text } from "@/components/ds/Text";
import { pickPhoneContact, type PickedContact } from "./phone-contacts";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { useMessages } from "@/i18n/messages";

/** The small "save as contact" switch drawn inside the Name field. */
export function SaveContactToggle({ value, onChange }: { value: boolean; onChange: (next: boolean) => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const m = useMessages().pay;
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={m.contacts.save}
      accessibilityState={{ checked: value }}
      accessibilityHint={m.contacts.saveHint}
      onPress={() => onChange(!value)}
      hitSlop={8}
      style={[styles.round, value && { backgroundColor: colors.accentSolid }]}
    >
      <Feather name={value ? "user-check" : "user-plus"} size={16} color={value ? colors.onSolid : colors.accent} />
    </Pressable>
  );
}

/**
 * "Choose from my phone's contacts": opens the phone's own picker and returns the
 * one person chosen (name and Rwandan mobile number). Nothing else is read.
 */
export function ContactPickButton({
  onPicked,
  onProblem,
  pick = pickPhoneContact,
  small = false,
  inverse = false,
  quiet = false,
  disabled = false,
}: {
  /** The slimmer pill used inside the receiver box. */
  small?: boolean;
  inverse?: boolean;
  /** An outlined, text-coloured button that fills its row (Minimal Pay). */
  quiet?: boolean;
  disabled?: boolean;
  onPicked: (contact: PickedContact) => void;
  onProblem: (message: string) => void;
  pick?: typeof pickPhoneContact;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const busy = useRef(false);
  const m = useMessages().pay;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={m.contacts.pick}
      disabled={disabled}
      onPress={async () => {
        if (busy.current) return;
        busy.current = true;
        Keyboard.dismiss();
        try {
          const result = await pick();
          if (result.ok) onPicked(result.contact);
          else if (!result.cancelled) onProblem(result.message);
        } finally { busy.current = false; }
      }}
      hitSlop={8}
      style={[styles.contacts, small && styles.contactsSmall, inverse && styles.contactsInverse, quiet && styles.contactsQuiet]}
    >
      <Feather name="users" size={small ? 14 : 18} color={quiet ? colors.textPrimary : colors.onSolid} />
      <Text variant={small ? "caption" : "label"} color={quiet ? "textPrimary" : "onSolid"}>{m.contacts.button}</Text>
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  contacts: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, borderRadius: 999, backgroundColor: colors.accentSolid },
  contactsInverse: { minHeight: 44, backgroundColor: "rgba(255,255,255,0.14)" },
  contactsQuiet: { flex: 1, minHeight: 50, justifyContent: "center", borderRadius: 16, backgroundColor: "transparent", borderWidth: 1, borderColor: colors.borderStrong },
  contactsSmall: { minHeight: 34, gap: 4, paddingHorizontal: 10 },
  round: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.accent,
  },
}));
