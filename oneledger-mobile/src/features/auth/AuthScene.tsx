// Sign-in, sign-up and the security code: the same night (or day) scene as the welcome journey,
// with the OneLedger mark alone in the middle, the form, and Fold waving from the hill.
// It is a picture of its own: Day or Night by the phone's clock (see journey/look.ts), not the app theme.
import Feather from "@expo/vector-icons/Feather";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useContext, useId, useRef, useState, type ReactNode, type Ref } from "react";
import { ActivityIndicator, InputAccessoryView, Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View, useWindowDimensions, type TextInputInstance, type TextInputProps, type ScrollViewInstance } from "react-native";
import { SafeAreaInsetsContext, SafeAreaView } from "react-native-safe-area-context";
import Svg, { Circle, Path } from "react-native-svg";

import { CenteredMark } from "@/components/brand/CenteredMark";
import { FoldFigure } from "@/components/brand/FoldFigure";
import { useFoldEnabled } from "@/components/brand/flags";
import { Text } from "@/components/ds";
import { PressableScale } from "@/components/ds/PressableScale";
import { LookSwitch } from "@/features/journey/JourneyFrame";
import { useJourneyLook } from "@/features/journey/look";
import { RevealFocusedField, useFocusedFieldInView } from "@/hooks/useFocusedFieldInView";
import { authScenes, journey } from "@/theme/journey-art";
import { getMessages, useMessages } from "@/i18n";
import { fonts, MAX_FONT_SCALE } from "@/theme/typography";
import { keyboardBehavior } from "@/lib/keyboard";

export const SCENES = authScenes;

export function useScene() {
  return SCENES[useJourneyLook()];
}

const STARS = [[40, 120, 1.6], [330, 90, 1.4], [300, 210, 1.2], [70, 300, 1.2], [360, 380, 1.6], [20, 470, 1.2], [200, 60, 1.1], [250, 330, 1]] as const;

function Backdrop({ width, height }: { width: number; height: number }) {
  const s = useScene();
  const fold = useFoldEnabled();
  // The hills keep their shape at any width; they sit in the last 154 px above the home indicator,
  // so the company line always has plain hill behind it and never crosses the path.
  const bottom = useContext(SafeAreaInsetsContext)?.bottom ?? 0;
  const top = height - 154 - bottom;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={width} height={height}>
        {STARS.map(([x, y, r], k) => <Circle key={k} cx={(x / 390) * width} cy={y} r={r} fill={s.star} />)}
        <Path d={`M0 ${top} C ${width * 0.28} ${top - 40}, ${width * 0.64} ${top - 35}, ${width} ${top} L ${width} ${height} L 0 ${height} Z`} fill={s.hillFar} />
        <Path d={`M0 ${top + 45} C ${width * 0.36} ${top + 18}, ${width * 0.7} ${top + 26}, ${width} ${top + 55} L ${width} ${height} L 0 ${height} Z`} fill={s.hillNear} />
        <Path d={`M-10 ${top + 100} C ${width * 0.31} ${top + 70}, ${width * 0.64} ${top + 80}, ${width + 10} ${top + 110}`} fill="none" stroke={journey.sand} strokeWidth={16} strokeLinecap="round" />
      </Svg>
      {fold ? <View style={[styles.fold, { bottom: 58 + bottom }]}><FoldFigure pose="welcome" height={112} /></View> : null}
    </View>
  );
}

/** The whole screen: scene behind, mark, title and line, then the form. */
export function AuthScene({ title, subtitle, children, footer }: { title: string; subtitle: string; children: ReactNode; footer?: ReactNode }) {
  const s = useScene();
  const look = useJourneyLook();
  const { width, height } = useWindowDimensions();
  const page = useRef<ScrollViewInstance>(null);
  const reveal = useFocusedFieldInView(page);
  return (
    <View style={[styles.screen, { backgroundColor: s.sky }]}>
      {/* iOS takes the status bar's colour from the screen; Android takes it from StatusBar. */}
      <Stack.Screen options={{ statusBarStyle: look === "night" ? "light" : "dark" }} />
      <StatusBar style={look === "night" ? "light" : "dark"} />
      <Backdrop width={width} height={height} />
      <SafeAreaView style={styles.fill} edges={["top", "left", "right", "bottom"]}>
        <KeyboardAvoidingView style={styles.fill} behavior={keyboardBehavior}>
          <ScrollView ref={page} style={styles.fill} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <View style={styles.top}>
              <CenteredMark animated onDark={look === "night"} />
              <View style={styles.switch}><LookSwitch /></View>
            </View>
            <Text accessibilityRole="header" style={[styles.title, { color: s.ink }]}>{title}</Text>
            <Text style={[styles.subtitle, { color: s.soft }]}>{subtitle}</Text>
            <RevealFocusedField.Provider value={reveal}>
              <View style={styles.form}>{children}</View>
            </RevealFocusedField.Provider>
            <View style={styles.grow} />
            {footer}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

/** A labelled field drawn for the scene: dark by night, paper by day. */
export function AuthField({ label, help, error, secret, style, ref, onFocus, ...input }: TextInputProps & { label: string; help?: string; error?: string | null; secret?: boolean; ref?: Ref<TextInputInstance> }) {
  const s = useScene();
  const [shown, setShown] = useState(false);
  const id = useId();
  const reveal = useContext(RevealFocusedField);
  const m = useMessages();
  const confirming = label === m.common.confirmPassword;
  const eyeLabel = shown ? (confirming ? m.common.hideConfirmPassword : m.common.hidePassword) : confirming ? m.common.showConfirmPassword : m.common.showPassword;
  // iPhone's number pad has no Return key, so it gets a "Done" bar, as TextField does.
  const doneBar = Platform.OS === "ios" && (input.keyboardType === "number-pad" || input.keyboardType === "phone-pad");
  return (
    <View style={styles.field}>
      <Text variant="label" style={{ color: s.ink }}>{label}</Text>
      <View>
        <TextInput
          ref={ref}
          // With the keyboard already up, moving here sends no keyboard event, so the page is told.
          onFocus={(e) => { onFocus?.(e); if (reveal) setTimeout(reveal, 60); }}
          accessibilityLabel={label}
          accessibilityHint={error ?? help}
          aria-invalid={!!error}
          maxFontSizeMultiplier={MAX_FONT_SCALE}
          // Android number pads close with their own Done key, as TextField sets.
          returnKeyType="done"
          inputAccessoryViewID={doneBar ? `${id}-done` : undefined}
          placeholderTextColor={s.hint}
          selectionColor={journey.amber}
          secureTextEntry={secret && !shown}
          style={[styles.input, { backgroundColor: s.field, borderColor: error ? journey.error : s.fieldBorder, color: s.fieldText }, secret && styles.inputSecret, style]}
          {...input}
        />
        {secret ? (
          <Pressable accessibilityRole="button" accessibilityLabel={eyeLabel} onPress={() => setShown(!shown)} style={styles.eye}>
            <Feather name={shown ? "eye-off" : "eye"} size={20} color={s.soft} />
          </Pressable>
        ) : null}
      </View>
      {doneBar ? (
        <InputAccessoryView nativeID={`${id}-done`}>
          <View style={[styles.doneBar, { backgroundColor: s.field, borderTopColor: s.fieldBorder }]}>
            <Pressable accessibilityRole="button" accessibilityLabel={getMessages().common.done} onPress={Keyboard.dismiss} hitSlop={8} style={styles.done}>
              <Text variant="bodyStrong" style={{ color: s.fieldText }}>{getMessages().common.done}</Text>
            </Pressable>
          </View>
        </InputAccessoryView>
      ) : null}
      {error ? <Text variant="label" accessibilityRole="alert" style={styles.error}>{error}</Text> : help ? <Text variant="caption" style={{ color: s.soft }}>{help}</Text> : null}
    </View>
  );
}

/** The amber action, as on the journey. */
export function AuthButton({ label, onPress, loading, disabled }: { label: string; onPress(): void; loading?: boolean; disabled?: boolean }) {
  const off = disabled || loading;
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      disabled={off}
      onPress={onPress}
      style={(pressed) => [styles.go, { backgroundColor: pressed ? journey.amberPressed : journey.amber, opacity: off && !loading ? 0.6 : 1 }]}
    >
      {loading ? <ActivityIndicator color={journey.onAmber} /> : <Text style={styles.goLabel}>{label}</Text>}
    </PressableScale>
  );
}

/** A plain text link in the scene's colours; `lead` is said before it, unlinked. */
export function AuthLink({ label, lead, onPress, align = "center" }: { label: string; lead?: string; onPress(): void; align?: "center" | "end" }) {
  const s = useScene();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={lead ? `${lead} ${label}` : label} onPress={onPress} hitSlop={4} style={[styles.link, { alignSelf: align === "end" ? "flex-end" : "center" }]}>
      <Text variant="label" style={{ color: s.ink }}>
        {lead ? `${lead} ` : ""}
        <Text variant="label" style={[styles.linkText, { color: s.link }]}>{label}</Text>
      </Text>
    </Pressable>
  );
}

/** Something to read before going on (an outage, a paused account): on its own paper. */
export function AuthNotice({ title, message, tone = "plain" }: { title: string; message: string; tone?: "plain" | "attention" }) {
  return (
    <View style={styles.notice} accessibilityRole="alert" accessible>
      <Feather name={tone === "attention" ? "clock" : "alert-circle"} size={20} color={tone === "attention" ? journey.error : journey.paperInk} />
      <View style={styles.fill}>
        <Text variant="bodyStrong" style={{ color: journey.paperInk }}>{title}</Text>
        <Text variant="label" style={{ color: journey.paperInk }}>{message}</Text>
      </View>
    </View>
  );
}

/** A line of plain text in the scene's softer colour. */
export function AuthNote({ children }: { children: string }) {
  const s = useScene();
  return <Text variant="label" style={{ color: s.soft, textAlign: "center" }}>{children}</Text>;
}

/** The company line, on the near hill below the path. */
export function AuthCompanyLine({ children }: { children: string }) {
  const s = useScene();
  return <Text variant="caption" style={[styles.company, { color: s.onHill }]}>{children}</Text>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, overflow: "hidden" },
  fill: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: 28, paddingBottom: 12 },
  top: { marginTop: 28, alignItems: "center", justifyContent: "center" },
  switch: { position: "absolute", right: -6, top: -6 },
  title: { marginTop: 36, textAlign: "center", fontFamily: fonts.semibold, fontSize: 32, lineHeight: 38, letterSpacing: -0.6 },
  subtitle: { marginTop: 8, textAlign: "center", fontFamily: fonts.regular, fontSize: 15, lineHeight: 21 },
  form: { marginTop: 28, gap: 14 },
  grow: { flexGrow: 1, minHeight: 150 },
  field: { gap: 6 },
  input: { minHeight: 52, borderRadius: 14, borderWidth: 1, paddingHorizontal: 16, paddingVertical: 12, fontSize: 16, fontFamily: fonts.regular },
  inputSecret: { paddingRight: 56 },
  eye: { position: "absolute", right: 4, top: 4, width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  doneBar: { flexDirection: "row", justifyContent: "flex-end", borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 16 },
  done: { minHeight: 44, justifyContent: "center", paddingHorizontal: 8 },
  error: { color: journey.error, backgroundColor: journey.paper, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4, alignSelf: "flex-start" },
  go: { minHeight: 54, borderRadius: 999, alignItems: "center", justifyContent: "center", paddingHorizontal: 20, paddingVertical: 12 },
  goLabel: { color: journey.onAmber, fontFamily: fonts.semibold, fontSize: 16 },
  link: { minHeight: 44, justifyContent: "center" },
  linkText: { fontFamily: fonts.semibold },
  notice: { flexDirection: "row", gap: 12, padding: 16, borderRadius: 14, backgroundColor: journey.paper },
  company: { textAlign: "center" },
  fold: { position: "absolute", left: 22 },
});
