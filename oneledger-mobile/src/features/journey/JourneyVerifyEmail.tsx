// Step 9 of the journey: the emailed code, in one box per digit.
import { router } from "expo-router";
import { Pressable, StyleSheet, TextInput, View } from "react-native";

import { Text } from "@/components/ds";
import { SIGNUP_CODE_LENGTH } from "@/features/auth/registration";
import { useVerifyEmail } from "@/features/auth/useVerifyEmail";
import { journey as c } from "@/theme/journey-art";
import { fonts } from "@/theme/typography";

import { JourneyField, Problem } from "./Fields";
import { JourneyFrame } from "./JourneyFrame";
import { useJourneyInk } from "./look";
import { JOURNEY_STEPS } from "./steps";
import { useMessages } from "@/i18n";

const place = JOURNEY_STEPS.indexOf("verify");

export function JourneyVerifyEmail() {
  const sky = { color: useJourneyInk().ink };
  const { saved, typed, setTyped, email, code, enterCode, problem, note, busy, resending, wait, verify, resend } = useVerifyEmail();
  const m = useMessages();
  const copy = m.steps.verify;
  const resendLabel = wait > 0 ? m.verify.resendIn(wait) : m.verify.resend;
  const offResend = !email || wait > 0 || busy || resending;
  return (
    <JourneyFrame
      step={place}
      progress={{ index: place, total: JOURNEY_STEPS.length }}
      title={copy.title}
      subtitle={saved ? m.verify.sentTo(SIGNUP_CODE_LENGTH, saved) : m.verify.fromEmail}
      primary={{ label: copy.cta, onPress: () => void verify(), loading: busy, disabled: resending || code.length !== SIGNUP_CODE_LENGTH || !email }}
      secondary={{ label: m.verify.usedLink, onPress: () => router.dismissTo("/sign-in") }}
    >
      {!saved ? <JourneyField label={m.common.email} value={typed} onChangeText={setTyped} placeholder={m.common.emailPlaceholder} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" /> : null}
      <View style={styles.code}>
        {Array.from({ length: SIGNUP_CODE_LENGTH }, (_, i) => (
          <View key={i} style={[styles.box, i === code.length && styles.next]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
            <Text style={styles.digit} maxFontSizeMultiplier={1.3}>{code[i] ?? ""}</Text>
          </View>
        ))}
        {/* The real field lies over the boxes, unseen, so typing, paste and autofill work as usual. */}
        <TextInput accessibilityLabel={m.verify.codeLabel} editable={!busy && !resending} value={code} onChangeText={enterCode} keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" maxLength={SIGNUP_CODE_LENGTH} onSubmitEditing={verify} caretHidden selectionColor="transparent" style={styles.input} />
      </View>
      <Problem>{problem}</Problem>
      {note ? <Text variant="label" style={sky} accessibilityLiveRegion="polite">{note}</Text> : null}
      <Pressable accessibilityRole="button" accessibilityLabel={resendLabel} accessibilityState={{ disabled: offResend }} disabled={offResend} onPress={resend} style={styles.resend}>
        <Text variant="label" style={offResend ? sky : styles.link}>{resendLabel}</Text>
      </Pressable>
    </JourneyFrame>
  );
}

const styles = StyleSheet.create({
  code: { flexDirection: "row", gap: 6, marginTop: 18 },
  box: { flex: 1, minHeight: 50, borderRadius: 10, borderWidth: 1.5, borderColor: c.sand, backgroundColor: c.paper, alignItems: "center", justifyContent: "center" },
  next: { borderColor: c.amber, borderWidth: 2 },
  digit: { color: c.paperInk, fontFamily: fonts.bold, fontSize: 20, lineHeight: 26 },
  input: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, color: "transparent", backgroundColor: "transparent" },
  link: { color: c.amber },
  resend: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
});
