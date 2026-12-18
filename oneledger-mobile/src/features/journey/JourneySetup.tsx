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
import { COUNTRIES, CURRENCIES, INTENTS, LOCALES, TIMEZONES, currencyForCountry, timezoneForCountry } from "@/features/onboarding/options";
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
  const [locale, setLocale] = useState<string>(saved?.locale === "fr" ? "fr" : "en");
  const [currency, setCurrency] = useState(saved?.currency ?? currencyForCountry(saved?.countryCode ?? "RW"));
  const [timezone, setTimezone] = useState(saved?.timezone ?? timezoneForCountry(saved?.countryCode ?? "RW"));
  const [phone, setPhone] = useState("");
  const [savedPhone, setSavedPhone] = useState<string | null>(null);
  const [intent, setIntent] = useState<string>(saved?.intent ?? "personal");
  const [intentKnown, setIntentKnown] = useState(!!saved?.intent);
  const [accountName, setAccountName] = useState("MTN MoMo (Primary)");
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
      setProblem("Couldn't save this step. Please try again.");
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
      if (has === null) return { ok: false, message: "Couldn't check your accounts. Please try again." };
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
  const copy = COPY[id];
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
          <JourneyField label="First name" value={firstName} onChangeText={setFirstName} editable={!busy} autoCapitalize="words" autoComplete="given-name" textContentType="givenName" returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => lastNameField.current?.focus()} />
          <JourneyField ref={lastNameField} label="Last name (optional)" returnKeyType="done" value={lastName} onChangeText={setLastName} editable={!busy} autoCapitalize="words" autoComplete="family-name" textContentType="familyName" />
          <Picked label="Country" options={COUNTRIES} value={country} onChange={pickCountry} />
          <Chips label="Language" options={LOCALES} value={locale} onChange={setLocale} />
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
          if (!number) return { ok: false, message: "Check the number. It should look like " + dialCode(country) + " 788 123 456." };
          const result = await saveContactPhone(number);
          if (result.ok) setSavedPhone(number);
          return result;
        }, () => go("preferences")),
      },
      secondary: { label: copy.skip!, onPress: () => go("preferences") },
      children: <JourneyField label="Mobile number" value={phone} onChangeText={setPhone} editable={!busy} placeholder={`${dialCode(country)} 788 123 456`} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" maxLength={24} help="Optional. We don't send a code to check it." />,
    };
  } else if (step === "preferences") {
    screen = {
      title: copy.title,
      subtitle: copy.sub,
      primary: { label: copy.cta, loading: busy, onPress: () => void run(() => savePreferences({ currency, timezone, locale }), () => (intentKnown ? afterAbout() : go("intent"))) },
      children: (
        <>
          <Picked label="Currency" options={asOptions(CURRENCIES)} value={currency} onChange={setCurrency} />
          <Picked label="Time zone" options={TIMEZONES} value={timezone} onChange={setTimezone} />
        </>
      ),
    };
  } else if (step === "intent") {
    // Only for someone who arrives without saved answers, for example from another phone.
    screen = {
      title: "What brings you here?",
      subtitle: "This shapes what you see. You can change it later.",
      primary: { label: "Continue", loading: busy, onPress: () => void run(() => saveIntent(intent), () => { setIntentKnown(true); afterAbout(); }) },
      children: <Choices label="How you will use OneLedger" options={INTENTS} value={intent} onChange={setIntent} />,
    };
  } else if (step === "lock") {
    screen = {
      title: copy.title,
      subtitle: copy.sub,
      primary: {
        label: copy.cta,
        loading: busy,
        onPress: () => void run(async () => ((await lock.setEnabled(true)) ? { ok: true } : { ok: false, message: "App lock was not turned on. Try again, or choose Not now." }), () => go("ready")),
      },
      secondary: { label: copy.skip!, onPress: () => go("ready") },
    };
  } else if (step === "ready") {
    const name = firstName.trim();
    screen = {
      title: name ? `${name}, you've reached camp` : copy.title,
      subtitle: copy.sub,
      primary: { label: plans.offer === null ? "Continue to my finances" : copy.cta, loading: busy || plans.checking, onPress: () => void run(() => onward(null), () => {}) },
      secondary: hasTracking && !plans.checking ? { label: "Set up automatic recording", onPress: () => void startTracking() } : undefined,
      children: (
        <Paper>
          <PaperLine name="Country" value={COUNTRIES.find((x) => x.value === country)?.label ?? country} />
          {savedPhone ? <PaperLine name="Mobile number" value={savedPhone} /> : null}
          <PaperLine name="Currency" value={currency} />
          <PaperLine name="Time zone" value={TIMEZONES.find((x) => x.value === timezone)?.label ?? timezone} />
          {intentKnown ? <PaperLine name="Using it for" value={INTENTS.find((x) => x.value === intent)?.label ?? intent} /> : null}
          {lock.available ? <PaperLine name="App lock" value={lock.enabled ? "On" : "Off"} /> : null}
        </Paper>
      ),
    };
  } else if (step === "account") {
    // Tracking attaches to an account, so one is asked for first if there is none.
    screen = {
      // It shares camp's place on the path, which carries no mark.
      need: null,
      title: "Which account are your messages for?",
      subtitle: "Automatic recording reads MTN MoMo messages in RWF. Add that account now; others can follow.",
      primary: {
        label: accountCreated ? "Continue" : "Add account and continue",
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
      secondary: { label: "Skip for now", onPress: () => void run(() => onward(null), () => {}) },
      children: accountCreated ? null : <JourneyField label="Account name" value={accountName} onChangeText={setAccountName} editable={!busy} autoCapitalize="words" maxLength={60} help="MTN MoMo, money in RWF." />,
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
    <JourneyFrame step={place} progress={{ index: place, total: JOURNEY_STEPS.length }} onBack={back} title={screen.title} subtitle={screen.subtitle} primary={screen.primary} secondary={screen.secondary} need={screen.need} hint={screen.hint}>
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
