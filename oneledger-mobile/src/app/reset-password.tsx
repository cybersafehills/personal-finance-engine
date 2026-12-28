import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import type { TextInputInstance } from "react-native";

import { AuthButton, AuthField, AuthLink, AuthNote, AuthNotice, AuthScene } from "@/features/auth/AuthScene";
import { requestPasswordReset, startPasswordReset, type PasswordReset, type ResetOutcome } from "@/features/auth/password-reset";
import {
  cleanCode, isSignupCode, mfaDigits, passwordError, passwordRequirementHint,
  RESEND_COOLDOWN_SECONDS, SIGNUP_CODE_MAX, validateRegistration,
} from "@/features/auth/registration";
import { useSession } from "@/features/auth/SessionProvider";
import { signInProblem } from "@/features/auth/sign-in-problem";
import { useHardwareBack } from "@/features/journey/useHardwareBack";
import { useLock } from "@/features/lock/LockProvider";
import { getMessages, useMessages } from "@/i18n";

type Step = "email" | "password" | "authenticator" | "done";
type Problem = Extract<ResetOutcome, { kind: "problem" }>;

// "Forgot password?" from start to finish: the email, then the code from it with the new
// password, then the authenticator code for those who use one. It ends signed in.
export default function ResetPassword() {
  const params = useLocalSearchParams<{ email?: string }>();
  const { signIn } = useSession();
  const { releaseAfterSignIn } = useLock();
  const m = useMessages();
  const t = m.resetPassword;
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState(params.email ?? "");
  const [emailError, setEmailError] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [factor, setFactor] = useState("");
  const [problem, setProblem] = useState<Problem | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState<"send" | "save" | null>(null);
  const [after, setAfter] = useState<{ title: string; message: string } | null>(null);
  /** The address the last code went to, when, and the reset it belongs to. */
  const sent = useRef<{ email: string; at: number; reset: PasswordReset } | null>(null);
  const [nextSendAt, setNextSendAt] = useState(0);
  const wait = useSecondsUntil(nextSendAt);
  const codeField = useRef<TextInputInstance>(null);
  const passwordField = useRef<TextInputInstance>(null);

  const back = () => { setProblem(null); setStep(step === "authenticator" ? "password" : "email"); };
  useHardwareBack(busy ? () => undefined : step === "password" || step === "authenticator" ? back : step === "done" ? () => router.dismissTo("/sign-in") : undefined);

  // Not autoFocus: this box is the password box, already on the page.
  useEffect(() => { if (step === "authenticator") passwordField.current?.focus(); }, [step]);

  // Return on the keyboard hands over what the box really holds: on a slow phone the state can be behind it.
  async function send(typed = email, again = false) {
    if (busy) return;
    const checked = validateRegistration(typed, "");
    setEmailError(checked.emailError);
    if (checked.emailError) return;
    setEmail(checked.email);
    setProblem(null);
    setNote(null);
    const last = sent.current;
    // Back to fix a typo that wasn't one: the code already sent is still good.
    if (last?.email === checked.email && Date.now() < last.at + RESEND_COOLDOWN_SECONDS * 1000) return setStep("password");
    setBusy("send");
    const result = await requestPasswordReset(checked.email);
    setBusy(null);
    if (!result.ok) return setProblem({ kind: "problem", field: "page", message: result.message });
    const now = Date.now();
    // A new code replaces the old one, but what this address already proved stays proved.
    sent.current = { email: checked.email, at: now, reset: last?.email === checked.email ? last.reset : startPasswordReset(checked.email) };
    setNextSendAt(now + RESEND_COOLDOWN_SECONDS * 1000);
    setCode("");
    if (again) setNote(getMessages().verify.sent);
    setStep("password");
  }

  /** Goes to the field that needs fixing: from the button, the keyboard leaves it out of sight above. */
  function show(found: Problem) {
    setProblem(found);
    if (found.field === "code") codeField.current?.focus();
    if (found.field === "password") passwordField.current?.focus();
  }

  /** The password is checked before the code is used, because a code works only once. */
  async function save(run: (reset: PasswordReset) => Promise<ResetOutcome>, chosen = password) {
    const current = sent.current;
    if (busy || !current) return;
    setProblem(null);
    setNote(null);
    setBusy("save");
    try {
      const outcome = await run(current.reset);
      if (outcome.kind === "problem") {
        if (outcome.field === "authenticator") setFactor("");
        // Anything about the password is fixed where it was typed.
        if (outcome.field === "password") setStep("password");
        return show(outcome);
      }
      if (outcome.kind === "authenticator") return setStep("authenticator");
      const result = await signIn(current.email, chosen);
      if (result.ok) return releaseAfterSignIn();
      // Changed, but not let in just now (too many tries, the opening-day hold, no connection).
      const why = signInProblem(result);
      setAfter({ title: why.kind === "inline" ? getMessages().signIn.unreachableTitle : why.title, message: why.message });
      setPassword("");
      setStep("done");
    } finally { setBusy(null); }
  }
  function finish(chosen = password) {
    setPassword(chosen);
    if (!isSignupCode(code)) return show({ kind: "problem", field: "code", message: m.account.session.wholeCode });
    const weak = passwordError(chosen);
    if (weak) return show({ kind: "problem", field: "password", message: weak });
    void save((reset) => reset.finish(code, chosen), chosen);
  }
  const authenticate = () => { if (factor.length === 6) void save((reset) => reset.confirm(factor, password)); };

  const ready = isSignupCode(code) && !!password;
  const at = (field: Problem["field"]) => problem?.field === field ? problem.message : null;
  const page = at("page");
  const pageNotice = page ? <AuthNotice title={t.failedTitle} message={page} /> : null;
  const toSignIn = <AuthLink label={t.backToSignIn} onPress={() => router.dismissTo("/sign-in")} />;

  if (step === "done") {
    return (
      <AuthScene title={t.doneTitle} subtitle={t.doneSub}>
        {after ? <AuthNotice title={after.title} message={after.message} tone="attention" /> : null}
        <AuthButton label={m.signIn.submit} onPress={() => router.dismissTo("/sign-in")} />
      </AuthScene>
    );
  }

  if (step === "authenticator") {
    return (
      <AuthScene title={m.mfa.title} subtitle={m.mfa.sub}>
        {pageNotice}
        {/* The password box, kept alive under the same key: when it leaves, iOS offers to save a password
            that isn't changed yet. */}
        <AuthField key="password" ref={passwordField} label={m.mfa.code} value={factor} onChangeText={(text) => { setFactor(mfaDigits(text)); setProblem(null); }} keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" onSubmitEditing={authenticate} error={at("authenticator")} help={m.mfa.help} />
        <AuthButton label={t.save} loading={busy === "save"} disabled={factor.length !== 6} onPress={authenticate} />
        <AuthNote>{t.lostAuthenticator}</AuthNote>
        {toSignIn}
      </AuthScene>
    );
  }

  if (step === "password") {
    return (
      <AuthScene title={t.newTitle} subtitle={t.sentTo(email)}>
        <AuthField key="code" ref={codeField} label={m.verify.codeLabel} value={code} onChangeText={(text) => { setCode(cleanCode(text)); setProblem(null); }} placeholder="123456" keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" maxLength={SIGNUP_CODE_MAX + 4} error={at("code")}
          // Number pads have no Return, but a separate keyboard does.
          onSubmitEditing={() => { if (password) finish(); else passwordField.current?.focus(); }} />
        {/* One box, as on the website: beside a second one iOS takes this for a new account and slides up
            "Use Strong Password?", wiping what was being typed. "password", not "newPassword": see sign-up.tsx. */}
        <AuthField key="password" ref={passwordField} label={t.newPassword} value={password} onChangeText={(text) => { setPassword(text); setProblem(null); }} onEndEditing={(e) => setPassword(e.nativeEvent.text)} placeholder={m.signUp.passwordPlaceholder} secret autoCapitalize="none" autoComplete="password" textContentType="password" returnKeyType="go" onSubmitEditing={(e) => finish(e.nativeEvent.text)} help={passwordRequirementHint()} error={at("password")} />
        {pageNotice}
        <AuthButton label={t.save} loading={busy === "save"} disabled={!ready || busy === "send"} onPress={() => finish()} />
        {note ? <AuthNote>{note}</AuthNote> : null}
        {wait > 0 ? <AuthNote>{m.verify.resendIn(wait)}</AuthNote> : <AuthLink label={m.verify.resend} onPress={() => void send(email, true)} />}
        <AuthLink label={t.otherEmail} onPress={() => { if (!busy) back(); }} />
      </AuthScene>
    );
  }

  return (
    <AuthScene title={t.title} subtitle={t.sub}>
      {pageNotice}
      <AuthField label={m.common.email} value={email} onChangeText={(text) => { setEmail(text); setEmailError(null); }} placeholder={m.common.emailPlaceholder} autoCapitalize="none" autoCorrect={false} autoComplete="email" keyboardType="email-address" textContentType="username" returnKeyType="go" onSubmitEditing={(e) => void send(e.nativeEvent.text)} error={emailError} />
      <AuthButton label={t.send} loading={busy === "send"} disabled={!email.trim()} onPress={() => void send()} />
      {toSignIn}
    </AuthScene>
  );
}

/** Whole seconds left, by the clock, so time spent in the mail app counts. */
function useSecondsUntil(at: number): number {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (!at) return;
    const update = () => setLeft(Math.max(0, Math.ceil((at - Date.now()) / 1000)));
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [at]);
  return left;
}
