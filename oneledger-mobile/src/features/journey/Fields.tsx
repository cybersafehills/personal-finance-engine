// The journey's own form controls. They sit on the drawn sky, which looks the same in light
// and dark mode, so they never take the app theme's colours.
import Feather from "@expo/vector-icons/Feather";
import { useContext, useId, useState, type Ref } from "react";
import { InputAccessoryView, Keyboard, Platform, Pressable, StyleSheet, TextInput, View, type TextInputInstance, type TextInputProps } from "react-native";

import { Text } from "@/components/ds";
import { PressableScale } from "@/components/ds/PressableScale";
import { journey as c } from "@/theme/journey-art";
import { RevealFocusedField } from "@/hooks/useFocusedFieldInView";
import { fonts } from "@/theme/typography";

import { useMessages } from "@/i18n";
import { useJourneyInk } from "./look";

/** Keyboards with no Return key on iPhone, so they get a "Done" bar above them. */
const NO_RETURN = new Set(["number-pad", "phone-pad", "decimal-pad", "numeric"]);

/** iPhone's "Done" bar for a keyboard without a Return key; it puts the keyboard away. */
export function DoneBar({ id }: { id: string }) {
  const m = useMessages();
  if (Platform.OS !== "ios") return null;
  return (
    <InputAccessoryView nativeID={id}>
      <View style={styles.doneBar}>
        <Pressable accessibilityRole="button" accessibilityLabel={m.common.done} onPress={Keyboard.dismiss} hitSlop={8} style={styles.done}>
          <Text variant="bodyStrong" style={styles.doneText}>{m.common.done}</Text>
        </Pressable>
      </View>
    </InputAccessoryView>
  );
}

/**
 * `secret`: a password, hidden until the eye beside it is pressed ("Show password").
 * `ref`: the box itself, so Return on the field above can move here.
 */
export function JourneyField({ label, help, error, secret, style, ref, onFocus, ...input }: TextInputProps & { label: string; help?: string; error?: string | null; secret?: boolean; ref?: Ref<TextInputInstance> }) {
  const sky = { color: useJourneyInk().ink };
  const [shown, setShown] = useState(false);
  const reveal = useContext(RevealFocusedField);
  const id = useId();
  const m = useMessages();
  const confirming = label === m.common.confirmPassword;
  const eyeLabel = shown ? (confirming ? m.common.hideConfirmPassword : m.common.hidePassword) : confirming ? m.common.showConfirmPassword : m.common.showPassword;
  const doneBar = Platform.OS === "ios" && !!input.keyboardType && NO_RETURN.has(input.keyboardType);
  return (
    <View style={styles.field}>
      <Text variant="label" style={[styles.label, sky]}>{label}</Text>
      <View>
        <TextInput
          ref={ref}
          accessibilityLabel={label}
          placeholderTextColor={c.hint}
          selectionColor={c.amber}
          secureTextEntry={secret && !shown}
          inputAccessoryViewID={doneBar ? `${id}-done` : undefined}
          style={[styles.input, error ? styles.wrong : null, secret && styles.inputSecret, style]}
          // With the keyboard already up, moving here sends no keyboard event, so the page is told.
          onFocus={(e) => { onFocus?.(e); if (reveal) setTimeout(reveal, 60); }}
          {...input}
        />
        {secret ? (
          <Pressable accessibilityRole="button" accessibilityLabel={eyeLabel} onPress={() => setShown(!shown)} style={styles.eye}>
            <Feather name={shown ? "eye-off" : "eye"} size={20} color={c.wood} />
          </Pressable>
        ) : null}
      </View>
      {doneBar ? <DoneBar id={`${id}-done`} /> : null}
      {error ? <Text variant="label" accessibilityRole="alert" style={styles.error}>{error}</Text> : help ? <Text variant="caption" style={[styles.label, sky]}>{help}</Text> : null}
    </View>
  );
}

/** Something went wrong: on its own paper so it reads over any part of the landscape. */
export function Problem({ children }: { children: string | null }) {
  if (!children) return null;
  return <Text variant="label" accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.problem}>{children}</Text>;
}

/** `mark` is a small drawing beside the label (a flag); it is never read aloud. */
type Option = { value: string; label: string; help?: string; mark?: string };

/** A few choices side by side. */
export function Chips({ label, options, value, onChange }: { label: string; options: readonly Option[]; value: string; onChange(value: string): void }) {
  const sky = { color: useJourneyInk().ink };
  return (
    <View style={styles.field}>
      <Text variant="label" style={[styles.label, sky]}>{label}</Text>
      <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {options.map((o) => {
          const on = o.value === value;
          return (
            <PressableScale key={o.value} accessibilityRole="radio" accessibilityLabel={o.label} accessibilityState={{ checked: on }} onPress={() => onChange(o.value)} style={[styles.chip, on && styles.chipOn]}>
              {o.mark ? <Text variant="bodyStrong" accessibilityElementsHidden importantForAccessibility="no">{o.mark}</Text> : null}
              <Text variant="bodyStrong" style={{ color: on ? c.onAmber : c.paperInk }}>{o.label}</Text>
            </PressableScale>
          );
        })}
      </View>
    </View>
  );
}

/** A list of choices, one to a row. */
export function Choices({ label, options, value, onChange }: { label: string; options: readonly Option[]; value: string | null; onChange(value: string): void }) {
  return (
    <View style={styles.list} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <PressableScale key={o.value} accessibilityRole="radio" accessibilityLabel={o.help ? `${o.label}, ${o.help}` : o.label} accessibilityState={{ checked: on }} onPress={() => onChange(o.value)} style={[styles.row, on && styles.rowOn]}>
            <View style={styles.fill}>
              <Text variant="bodyStrong" style={styles.ink}>{o.label}</Text>
              {o.help ? <Text variant="caption" style={styles.ink}>{o.help}</Text> : null}
            </View>
            {on ? <Feather name="check" size={18} color={c.amber} /> : null}
          </PressableScale>
        );
      })}
    </View>
  );
}

/** One current choice with "Change", which opens the full list in place. */
export function Picked({ label, options, value, onChange }: { label: string; options: readonly Option[]; value: string; onChange(value: string): void }) {
  const sky = { color: useJourneyInk().ink };
  const [open, setOpen] = useState(false);
  const m = useMessages();
  const current = options.find((o) => o.value === value)?.label ?? value;
  return (
    <View style={styles.field}>
      <Text variant="label" style={[styles.label, sky]}>{label}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={m.fields.changeLabel(label, current)} accessibilityState={{ expanded: open }} onPress={() => setOpen((o) => !o)} style={styles.row}>
        <Text variant="bodyStrong" style={[styles.ink, styles.fill]}>{current}</Text>
        <Text variant="label" style={styles.change}>{open ? m.common.close : m.common.change}</Text>
      </Pressable>
      {open ? <Choices label={label} options={options} value={value} onChange={(v) => { onChange(v); setOpen(false); }} /> : null}
    </View>
  );
}

/** Words on their own paper, for summaries. */
export function Paper({ children }: { children: React.ReactNode }) {
  return <View style={styles.paper}>{children}</View>;
}

export function PaperLine({ name, value }: { name: string; value: string }) {
  return (
    <View style={styles.line} accessible accessibilityLabel={`${name}: ${value}`}>
      <Text variant="label" style={styles.lineName}>{name}</Text>
      <Text variant="bodyStrong" style={[styles.ink, styles.lineValue]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  field: { marginTop: 14, gap: 6 },
  label: {},
  input: { minHeight: 50, borderRadius: 14, borderWidth: 1.5, borderColor: c.edge, backgroundColor: c.paper, color: c.paperInk, paddingHorizontal: 14, paddingVertical: 10, fontSize: 16, fontFamily: fonts.medium },
  wrong: { borderColor: c.error },
  inputSecret: { paddingRight: 56 },
  eye: { position: "absolute", right: 4, top: 3, width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  error: { color: c.error, backgroundColor: c.paper, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4 },
  problem: { marginTop: 12, color: c.error, backgroundColor: c.paper, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { minHeight: 44, paddingHorizontal: 18, borderRadius: 999, borderWidth: 1.5, borderColor: c.edge, backgroundColor: c.paper, alignItems: "center", justifyContent: "center" },
  chipOn: { backgroundColor: c.amber, borderColor: c.amber },
  list: { marginTop: 10, gap: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 50, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 14, borderWidth: 1.5, borderColor: c.edge, backgroundColor: c.paper },
  rowOn: { borderColor: c.amber },
  ink: { color: c.paperInk },
  change: { color: c.amberPressed },
  paper: { marginTop: 16, borderRadius: 18, backgroundColor: c.paper, paddingHorizontal: 16, paddingVertical: 8 },
  line: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", columnGap: 12, paddingVertical: 8 },
  lineName: { color: c.hint },
  lineValue: { flexShrink: 1, textAlign: "right" },
  doneBar: { flexDirection: "row", justifyContent: "flex-end", paddingHorizontal: 16, paddingVertical: 8, backgroundColor: c.paper, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.sand },
  done: { minHeight: 36, justifyContent: "center", paddingHorizontal: 8 },
  doneText: { color: c.paperInk },
});
