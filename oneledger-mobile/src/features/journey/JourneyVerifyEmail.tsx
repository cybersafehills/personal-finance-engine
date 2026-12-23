// Step 9 of the journey: the emailed code, in one box per digit.
import { router } from "expo-router";
import { useRef } from "react";
import { Platform, Pressable, StyleSheet, TextInput, View, type TextInputInstance } from "react-native";

import { Text } from "@/components/ds";
import { isSignupCode, SIGNUP_CODE_MAX, signupCodeBoxes } from "@/features/auth/registration";
import { useVerifyEmail } from "@/features/auth/useVerifyEmail";
import { journey as c } from "@/theme/journey-art";
import { fonts } from "@/theme/typography";

import { DoneBar, JourneyField, Problem } from "./Fields";
import { JourneyFrame } from "./JourneyFrame";
import { useJourneyInk } from "./look";
import { JOURNEY_STEPS } from "./steps";
import { useMessages } from "@/i18n";

const place = JOURNEY_STEPS.indexOf("verify");
/** Unseen but still touchable on iOS (which ignores views under 0.01). */
export const HIDDEN_FIELD_OPACITY = 0.02;

export function JourneyVerifyEmail() {
  const sky = { color: useJourneyInk().ink };
  const { saved, typed, setTyped, email, code, enterCode, problem, note, busy, resending, wait, verify, resend } = useVerifyEmail();
  const m = useMessages();
  const copy = m.steps.verify;
  const resendLabel = wait > 0 ? m.verify.resendIn(wait) : m.verify.resend;
  const offResend = !email || wait > 0 || busy || resending;
  const codeField = useRef<TextInputInstance>(null);
  // Not a controlled field: pushing `value` back on every key raced fast typing on iOS, which
  // dropped digits (and could show them twice). The field keeps its own text; it is only
  // corrected when cleaning changed it, such as a pasted "174 299".
  const typeCode = (t: string) => {
    const clean = enterCode(t);
    if (clean !== t) codeField.current?.setNativeProps?.({ text: clean });
  };
  return (
    <JourneyFrame
      step={place}
      progress={place}
      title={copy.title}
      subtitle={saved ? m.account.session.codeSentTo(saved) : m.verify.fromEmail}
      primary={{ label: copy.cta, onPress: () => void verify(), loading: busy, disabled: resending || !isSignupCode(code) || !email }}
      hint={m.verify.hint}
      secondary={{ label: m.verify.usedLink, onPress: () => router.dismissTo("/sign-in") }}
      onBack={busy ? undefined : () => (router.canGoBack() ? router.back() : router.replace("/sign-up"))}
    >
      {!saved ? <JourneyField label={m.common.email} value={typed} onChangeText={setTyped} placeholder={m.common.emailPlaceholder} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => codeField.current?.focus()} /> : null}
      <View style={styles.code}>
        {Array.from({ length: signupCodeBoxes(code) }, (_, i) => (
          <View key={i} style={[styles.box, i === code.length && styles.next]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
            <Text style={styles.digit} maxFontSizeMultiplier={1.3}>{code[i] ?? ""}</Text>
          </View>
        ))}
        {/* The real field lies over the boxes, unseen, so typing, paste and autofill work as usual.
            Its own text is hidden by near-zero opacity, not a transparent colour: iOS can draw the
            typed or autofilled digits anyway, which showed every digit twice. It stays just above
            0.01, below which iOS stops sending it taps. */}
        <TextInput ref={codeField} inputAccessoryViewID={Platform.OS === "ios" ? "verify-code-done" : undefined} testID="verification-code-input" accessibilityLabel={m.verify.codeLabel} editable={!busy && !resending} defaultValue={code} onChangeText={typeCode} keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" maxLength={SIGNUP_CODE_MAX + 4} onSubmitEditing={verify} caretHidden selectionColor="transparent" style={styles.input} />
      </View>
      {/* The number pad has no Return key on iPhone. */}
      <DoneBar id="verify-code-done" />
      <Problem>{problem}</Problem>
      {note ? <Text variant="label" style={sky} accessibilityLiveRegion="polite">{note}</Text> : null}
      <Pressable accessibilityRole="button" accessibilityLabel={resendLabel} accessibilityState={{ disabled: offResend }} disabled={offResend} onPress={resend} style={styles.resend}>
        <Text variant="label" style={offResend ? sky : [styles.link, sky]}>{resendLabel}</Text>
      </Pressable>
    </JourneyFrame>
  );
}

const styles = StyleSheet.create({
  code: { flexDirection: "row", gap: 6, marginTop: 18 },
  box: { flex: 1, minHeight: 50, borderRadius: 10, borderWidth: 1.5, borderColor: c.edge, backgroundColor: c.paper, alignItems: "center", justifyContent: "center" },
  next: { borderColor: c.amber, borderWidth: 2 },
  digit: { color: c.paperInk, fontFamily: fonts.bold, fontSize: 20, lineHeight: 26 },
  input: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, opacity: HIDDEN_FIELD_OPACITY, color: "transparent", backgroundColor: "transparent", fontSize: 1, letterSpacing: 0 },
  // The sky's own ink: amber is too faint on the pale morning.
  link: { textDecorationLine: "underline" },
  resend: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
});
