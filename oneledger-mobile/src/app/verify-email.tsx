import { router } from "expo-router";
import { StyleSheet, View } from "react-native";

import { Button, Screen, Text, TextField } from "@/components/ds";
import { SIGNUP_CODE_LENGTH } from "@/features/auth/registration";
import { useVerifyEmail } from "@/features/auth/useVerifyEmail";
import { journeyFlow } from "@/features/journey/enabled";
import { JourneyVerifyEmail } from "@/features/journey/JourneyVerifyEmail";
import { useMessages } from "@/i18n/messages";
import { makeStyles } from "@/theme/ThemeProvider";
import { space } from "@/theme/tokens";

// The second half of creating an account: the code from the email. The same email also has
// a link; opening it in a browser confirms the address there, so "I used the link" sends
// the person to sign in with the password they just chose.
export default function VerifyEmail() {
  return journeyFlow() ? <JourneyVerifyEmail /> : <PlainVerifyEmail />;
}

function PlainVerifyEmail() {
  const styles = useStyles();
  const { saved, typed, setTyped, email, code, enterCode, problem, note, busy, resending, wait, verify, resend } = useVerifyEmail();
  const all = useMessages();
  const m = all.growth.plain;

  return (
    <Screen edges={["top", "left", "right", "bottom"]} contentStyle={styles.content}>
      <View style={styles.header}>
        <Text variant="title" accessibilityRole="header" style={styles.heading}>{m.checkEmail}</Text>
        <Text color="textSecondary">
          {saved ? all.verify.sentTo(SIGNUP_CODE_LENGTH, saved) : all.verify.fromEmail}
        </Text>
      </View>

      {!saved ? (
        <TextField label={all.common.email} value={typed} onChangeText={setTyped} placeholder={all.common.emailPlaceholder} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" />
      ) : null}

      <TextField
        label={all.verify.codeLabel}
        editable={!busy && !resending}
        value={code}
        onChangeText={enterCode}
        placeholder={"12345678".slice(0, SIGNUP_CODE_LENGTH)}
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        maxLength={SIGNUP_CODE_LENGTH}
        returnKeyType="go"
        onSubmitEditing={verify}
        error={problem ?? undefined}
      />
      {note ? <Text variant="label" color="textSecondary" accessibilityLiveRegion="polite">{note}</Text> : null}

      <Button label={m.verifyContinue} fullWidth loading={busy} disabled={resending || code.length !== SIGNUP_CODE_LENGTH || !email} onPress={verify} />
      <Button label={wait > 0 ? all.verify.resendIn(wait) : all.verify.resend} variant="secondary" fullWidth loading={resending} disabled={!email || wait > 0 || busy} onPress={resend} />

      <View style={styles.grow} />

      <Text variant="caption" color="textMuted" style={styles.center}>{m.openedLink}</Text>
      <Button label={all.verify.usedLink} variant="ghost" fullWidth onPress={() => router.dismissTo("/sign-in")} />
    </Screen>
  );
}

const useStyles = makeStyles(() => StyleSheet.create({
  content: { flexGrow: 1, paddingHorizontal: space[6], paddingBottom: space[4], gap: space[3] },
  header: { gap: space[2], marginTop: space[6], marginBottom: space[2] },
  heading: { fontSize: 30, lineHeight: 36 },
  center: { textAlign: "center" },
  grow: { flexGrow: 1 },
}));
