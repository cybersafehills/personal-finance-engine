// Steps 10 to 15: who the person is, how money reads, the app lock, a summary at camp and the
// plans. It saves with the same database functions as the plain setup screen, step by step,
// so closing the app midway resumes where it stopped.
import { useRef, useState } from "react";
import { Alert, Platform, type TextInputInstance } from "react-native";

import { useSession } from "@/features/auth/SessionProvider";
import { captureSupported } from "@/features/capture/capture";
import { useLock } from "@/features/lock/LockProvider";
import { setAfterSetupRoute } from "@/features/onboarding/after-setup";
import { dialCode, internationalPhone } from "@/features/onboarding/phone";
import { CURRENCIES, LOCALES, countryOptions, currencyForCountry, intentOptions, timezoneForCountry, timezoneOptions } from "@/features/onboarding/options";
import { getMessages, setLocale, useLocale, useMessages } from "@/i18n";
import { completeSetup, createFirstAccount, hasAccount, saveContactPhone, saveIntent, savePreferences, saveProfile, type SaveResult } from "@/features/onboarding/service";
import { useSetupGate } from "@/features/onboarding/SetupGate";

import { Chips, Choices, JourneyField, Paper, PaperLine, Picked, Problem } from "./Fields";
import { JourneyFrame, type JourneyFrameProps } from "./JourneyFrame";
import { JourneyPlans } from "./JourneyPlans";
import { COPY, JOURNEY_STEPS, NEED_HINT, type JourneyStepId } from "./steps";
import { useHardwareBack } from "./useHardwareBack";
import { usePlanStep } from "./usePlanStep";

type Step = "name" | "phone" | "preferences" | "intent" | "lock" | "ready" | "account" | "plans";

/** Where each screen stands on the path. The two extra ones share their neighbour's spot. */
const PLACE: Record<Step, JourneyStepId> = { name: "name", phone: "phone", preferences: "preferences", intent: "preferences", lock: "lock", ready: "ready", account: "ready", plans: "plans" };
const asOptions = (values: readonly string[]) => values.map((v) => ({ value: v, label: v }));

export function JourneySetup() {
  const gate = useSetupGate();
  const saved = gate.state;
  const lock = useLock();
  const plans = usePlanStep();
  const hasTracking = Platform.OS === "ios" || (Platform.OS === "android" && captureSupported);
  const trackingRoute = Platform.OS === "android" ? "/connect" : "/shortcuts";
  const offerLock = lock.available && !lock.enabled;
  const m = useMessages();
  const COUNTRIES = countryOptions(m);
  const TIMEZONES = timezoneOptions(m);
  const INTENTS = intentOptions(m);

  const [step, setStep] = useState<Step>(() => {
    // The number has no saved progress of its own, so it is offered again until the step after it is saved.
    if (saved?.step === "preferences") return "phone";
    if (saved?.step === "setup") return !saved.intent ? "intent" : offerLock ? "lock" : "ready";
    return "name";
  });
  const [lockShown] = useState(offerLock);
  const [firstName, setFirstName] = useState(saved?.firstName ?? "");
  const [lastName, setLastName] = useState(saved?.lastName ?? "");
  const [country, setCountry] = useState(saved?.countryCode ?? "RW");
  // The app's language: choosing one here applies it at once, before it is saved.
  const locale = useLocale();
  const [currency, setCurrency] = useState(saved?.currency ?? currencyForCountry(saved?.countryCode ?? "RW"));
  const [timezone, setTimezone] = useState(saved?.timezone ?? timezoneForCountry(saved?.countryCode ?? "RW"));
  const [phone, setPhone] = useState("");
  const [savedPhone, setSavedPhone] = useState<string | null>(null);
  const [intent, setIntent] = useState<string>(saved?.intent ?? "personal");
  const [intentKnown, setIntentKnown] = useState(!!saved?.intent);
  // The suggested name follows the language until the person types their own.
  const [typedAccountName, setAccountName] = useState<string | null>(null);
  const accountName = typedAccountName ?? m.setup.defaultAccountName;
  const [accountCreated, setAccountCreated] = useState(false);
  /** Where to land once setup is done. */
  const [route, setRoute] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const lastNameField = useRef<TextInputInstance>(null);

  async function run(work: () => Promise<SaveResult>, then: () => void | Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setProblem(null);
    try {
      const result = await work();
      if (!result.ok) return setProblem(result.message);
      await then();
    } catch {
      setProblem(getMessages().setup.stepFailed);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  const go = (next: Step) => { setProblem(null); setStep(next); };
  const afterAbout = () => go(lockShown && !lock.enabled ? "lock" : "ready");

  async function complete(to: string | null): Promise<SaveResult> {
    const result = await completeSetup();
    if (!result.ok) return result;
    setAfterSetupRoute(to);
    // The gate learns the questions are done and the app takes over.
    await gate.refresh();
    return result;
  }

  /** From camp: the plans if there are any to show, otherwise straight in. */
  async function onward(to: string | null): Promise<SaveResult> {
    setRoute(to);
    if (!plans.offer) return complete(to);
    plans.viewed();
    go("plans");
    return { ok: true };
  }

  function startTracking() {
    return run(async () => {
      const has = await hasAccount();
      if (has === null) return { ok: false, message: getMessages().setup.accountsUnchecked };
      if (has) return onward(trackingRoute);
      go("account");
      return { ok: true };
    }, () => {});
  }

  function pickCountry(code: string) {
    setCountry(code);
    // The defaults follow the country until the person picks their own.
    setCurrency(currencyForCountry(code));
    setTimezone(timezoneForCountry(code));
  }

  const BACK: Partial<Record<Step, Step>> = {
    phone: "name",
    preferences: "phone",
    intent: "preferences",
    lock: "preferences",
    ready: lockShown && !lock.enabled ? "lock" : "preferences",
    account: accountCreated ? undefined : "ready",
    plans: "ready",
  };
  const previous = BACK[step];
  const { signOut } = useSession();
  // The name comes right after the email is confirmed, so the account already exists: going back
  // from here means leaving setup, which signs out. Nothing typed so far is lost.
  const leave = () =>
    Alert.alert(LEAVE_SETUP.title, LEAVE_SETUP.message, [
      { text: LEAVE_SETUP.stay, style: "cancel" },
      { text: LEAVE_SETUP.leave, style: "destructive", onPress: () => void signOut() },
    ]);
  const back = busy ? undefined : previous ? () => go(previous) : step === "name" ? leave : undefined;
  useHardwareBack(back);

  const id = PLACE[step];
  const place = JOURNEY_STEPS.indexOf(id);
  const copy = m.steps[id];
  const t = m.setup;
  // Each screen only describes itself; one frame draws them all, so the walk stays continuous.
  let screen: Pick<JourneyFrameProps, "title" | "subtitle" | "primary" | "secondary" | "children" | "need" | "hint">;

  if (step === "name") {
    screen = {
      title: copy.title,
      subtitle: copy.sub,
      primary: { label: copy.cta, loading: busy, disabled: !firstName.trim(), onPress: () => void run(() => saveProfile({ firstName, lastName, countryCode: country, locale }), () => go("phone")) },
      hint: NEED_HINT.name,
      children: (
        <>
          <JourneyField label={t.firstName} value={firstName} onChangeText={setFirstName} editable={!busy} autoCapitalize="words" autoComplete="given-name" textContentType="givenName" returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => lastNameField.current?.focus()} />
          <JourneyField ref={lastNameField} label={t.lastName} returnKeyType="done" value={lastName} onChangeText={setLastName} editable={!busy} autoCapitalize="words" autoComplete="family-name" textContentType="familyName" />
          <Picked label={t.country} options={COUNTRIES} value={country} onChange={pickCountry} />
          <Chips label={m.common.language} options={LOCALES} value={locale} onChange={(next) => setLocale(next)} />
        </>
      ),
    };
  } else if (step === "phone") {
    screen = {
      title: copy.title,
      subtitle: copy.sub,
      primary: {
        label: copy.cta,
        loading: busy,
        disabled: !phone.trim(),
        onPress: () => void run(async () => {
          const number = internationalPhone(phone, country);
          if (!number) return { ok: false, message: t.checkNumber(`${dialCode(country)} 788 123 456`) };
          const result = await saveContactPhone(number);
          if (result.ok) setSavedPhone(number);
          return result;
        }, () => go("preferences")),
      },
      secondary: { label: copy.skip!, onPress: () => go("preferences") },
      children: <JourneyField label={t.mobileNumber} value={phone} onChangeText={setPhone} editable={!busy} placeholder={`${dialCode(country)} 788 123 456`} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" maxLength={24} help={t.mobileHelp} />,
    };
  } else if (step === "preferences") {
    screen = {
      title: copy.title,
      subtitle: copy.sub,
      primary: { label: copy.cta, loading: busy, onPress: () => void run(() => savePreferences({ currency, timezone, locale }), () => (intentKnown ? afterAbout() : go("intent"))) },
      children: (
        <>
          <Picked label={t.currency} options={asOptions(CURRENCIES)} value={currency} onChange={setCurrency} />
          <Picked label={t.timeZone} options={TIMEZONES} value={timezone} onChange={setTimezone} />
        </>
      ),
    };
  } else if (step === "intent") {
    // Only for someone who arrives without saved answers, for example from another phone.
    screen = {
      title: t.intentTitle,
      subtitle: t.intentSub,
      primary: { label: m.common.continue, loading: busy, onPress: () => void run(() => saveIntent(intent), () => { setIntentKnown(true); afterAbout(); }) },
      children: <Choices label={t.intentLabel} options={INTENTS} value={intent} onChange={setIntent} />,
    };
  } else if (step === "lock") {
    screen = {
      title: copy.title,
      subtitle: copy.sub,
      primary: {
        label: copy.cta,
        loading: busy,
        onPress: () => void run(async () => ((await lock.setEnabled(true)) ? { ok: true } : { ok: false, message: t.lockFailed }), () => go("ready")),
      },
      secondary: { label: copy.skip!, onPress: () => go("ready") },
    };
  } else if (step === "ready") {
    const name = firstName.trim();
    screen = {
      title: name ? t.readyTitle(name) : copy.title,
      subtitle: copy.sub,
      primary: { label: plans.offer === null ? t.continueToFinances : copy.cta, loading: busy || plans.checking, onPress: () => void run(() => onward(null), () => {}) },
      secondary: hasTracking && !plans.checking ? { label: t.setUpRecording, onPress: () => void startTracking() } : undefined,
      children: (
        <Paper>
          <PaperLine name={t.country} value={COUNTRIES.find((x) => x.value === country)?.label ?? country} />
          {savedPhone ? <PaperLine name={t.mobileNumber} value={savedPhone} /> : null}
          <PaperLine name={t.currency} value={currency} />
          <PaperLine name={t.timeZone} value={TIMEZONES.find((x) => x.value === timezone)?.label ?? timezone} />
          {intentKnown ? <PaperLine name={t.usingItFor} value={INTENTS.find((x) => x.value === intent)?.label ?? intent} /> : null}
          {lock.available ? <PaperLine name={t.appLock} value={lock.enabled ? t.on : t.off} /> : null}
        </Paper>
      ),
    };
  } else if (step === "account") {
    // Tracking attaches to an account, so one is asked for first if there is none.
    screen = {
      // It shares camp's place on the path, which carries no mark.
      need: null,
      title: t.accountTitle,
      subtitle: t.accountSub,
      primary: {
        label: accountCreated ? m.common.continue : t.addAccount,
        loading: busy,
        onPress: () => void run(async () => {
          if (!accountCreated) {
            const result = await createFirstAccount({ name: accountName, provider: "mtn_momo", currency: "RWF" });
            if (!result.ok) return result;
            setAccountCreated(true);
          }
          return onward(trackingRoute);
        }, () => {}),
      },
      secondary: { label: t.skipForNow, onPress: () => void run(() => onward(null), () => {}) },
      children: accountCreated ? null : <JourneyField label={t.accountName} value={accountName} onChangeText={setAccountName} editable={!busy} autoCapitalize="words" maxLength={60} help={t.accountHelp} />,
    };
  } else {
    screen = {
      title: copy.title,
      subtitle: copy.sub,
      primary: { label: copy.cta, loading: busy, onPress: () => void run(async () => { await plans.close(); return complete(route); }, () => {}) },
      children: <JourneyPlans plan={plans.plan} interval={plans.interval} reason={plans.offer?.reason ?? ""} onPlan={plans.choosePlan} onInterval={plans.chooseInterval} />,
    };
  }

  return (
    <JourneyFrame step={place} progress={place} onBack={back} title={screen.title} subtitle={screen.subtitle} primary={screen.primary} secondary={screen.secondary} need={screen.need} hint={screen.hint}>
      {screen.children}
      <Problem>{problem}</Problem>
    </JourneyFrame>
  );
}

/** Back on the first setup step: the account exists, so leaving setup signs out. */
export const LEAVE_SETUP = {
  title: "Leave setup?",
  message: "Your account is saved. Sign in again any time to finish setting up.",
  stay: "Stay",
  leave: "Sign out",
} as const;
