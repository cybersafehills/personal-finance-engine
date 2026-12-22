// Steps 10 to 15: who the person is, how money reads, the app lock, a summary at camp, then
// Automatic Tracking, the style and theme, the plans and their wallets, always in that order. The app opens after the last.
// It saves with the same database functions as the plain setup screen, step by step,
// so closing the app midway resumes where it stopped.
import { useEffect, useRef, useState } from "react";
import { Alert, Platform, type TextInputInstance } from "react-native";

import { ChooseStyle } from "@/features/app-experience/ChooseStyle";
import { useSession } from "@/features/auth/SessionProvider";
import { captureSupported } from "@/features/capture/capture";
import { useLock } from "@/features/lock/LockProvider";
import { Paywall } from "@/features/plan/Paywall";
import { FIRST_BALANCE_ROUTE, setAfterSetupRoute } from "@/features/onboarding/after-setup";
import { CURRENCIES, LOCALES, countryOptions, currencyForCountry, intentOptions, timezoneForCountry, timezoneOptions } from "@/features/onboarding/options";
import { loadPendingCheck } from "@/features/ios-shortcuts/store";
import { loadGender, saveGender, type Gender } from "@/features/profile/gender";
import { getMessages, setLocale, useLocale, useMessages } from "@/i18n";
import en from "@/i18n/messages/en";
import { completeSetup, createFirstAccount, hasAccount, saveIntent, savePreferences, saveProfile, type SaveResult } from "@/features/onboarding/service";
import { useSetupGate } from "@/features/onboarding/SetupGate";

import { Chips, Choices, JourneyField, Paper, PaperLine, Picked, Problem } from "./Fields";
import { JourneyFrame, type JourneyFrameProps } from "./JourneyFrame";
import { SetupAvatar, useSetupAvatar } from "./SetupAvatar";
import { JOURNEY_STEPS, type JourneyStepId } from "./steps";
import { TrackingSetupStep, TrackingStep } from "./TrackingStep";
import { useHardwareBack } from "./useHardwareBack";
import { usePhoneStep } from "./usePhoneStep";
import { usePlanStep } from "./usePlanStep";
import { useStyleStep } from "./useStyleStep";
import { WalletsStep } from "./WalletsStep";

type Step = "name" | "phone" | "preferences" | "intent" | "lock" | "ready" | "tracking" | "account" | "trackingSetup" | "style" | "plans" | "wallets";

/** Where each screen stands on the path. The extra ones share their neighbour's spot. */
const PLACE: Record<Step, JourneyStepId> = { name: "name", phone: "phone", preferences: "preferences", intent: "preferences", lock: "lock", ready: "ready", tracking: "ready", account: "ready", trackingSetup: "ready", style: "ready", plans: "plans", wallets: "plans" };
const asOptions = (values: readonly string[]) => values.map((v) => ({ value: v, label: v }));

export function JourneySetup() {
  const gate = useSetupGate();
  const { signOut, session } = useSession();
  const userId = session?.user?.id ?? null;
  const saved = gate.state;
  const lock = useLock();
  const plans = usePlanStep();
  const style = useStyleStep(userId);
  const [plansDone, setPlansDone] = useState(false);
  const hasTracking = Platform.OS === "ios" || (Platform.OS === "android" && captureSupported);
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
  const [gender, setGender] = useState<Gender | null>(null);
  const genderAsked = useRef(false);
  const avatar = useSetupAvatar(userId, gender);
  useEffect(() => {
    if (!userId) return;
    let active = true;
    // Coming back to setup keeps the answer already given.
    void loadGender(userId).then((saved) => { if (active && !genderAsked.current) setGender(saved); });
    return () => { active = false; };
  }, [userId]);
  const [country, setCountry] = useState(saved?.countryCode ?? "RW");
  // The app's language: choosing one here applies it at once, before it is saved.
  const locale = useLocale();
  const [currency, setCurrency] = useState(saved?.currency ?? currencyForCountry(saved?.countryCode ?? "RW"));
  const [timezone, setTimezone] = useState(saved?.timezone ?? timezoneForCountry(saved?.countryCode ?? "RW"));
  const [savedPhone, setSavedPhone] = useState<string | null>(null);
  const [intent, setIntent] = useState<string>(saved?.intent ?? "personal");
  const [intentKnown, setIntentKnown] = useState(!!saved?.intent);
  // The suggested name follows the language until the person types their own.
  const [typedAccountName, setAccountName] = useState<string | null>(null);
  const accountName = typedAccountName ?? m.setup.defaultAccountName;
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  // iOS can close OneLedger while Shortcuts is in front: come back to the check that was under way.
  const resumable = Platform.OS === "ios" && saved?.step === "setup" && !!saved.intent;
  useEffect(() => {
    if (!resumable) return;
    let active = true;
    void loadPendingCheck().then((check) => { if (active && check) setStep("trackingSetup"); });
    return () => { active = false; };
  }, [resumable]);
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

  async function complete(unread: boolean): Promise<SaveResult> {
    const result = await completeSetup();
    if (!result.ok) return result;
    // The wallets were asked for just now, unless they could not be read: then Home asks.
    setAfterSetupRoute(unread ? FIRST_BALANCE_ROUTE : null);
    // The gate learns the questions are done and the app takes over.
    await gate.refresh();
    return result;
  }

  const plansNext = () => go(plans.offer && !plansDone ? "plans" : "wallets");
  /** After Automatic Tracking: the style, then the plans if there are any to show, then the wallets. */
  const onward = () => (style.offer ? go("style") : plansNext());

  function startTracking() {
    return run(async () => {
      const has = await hasAccount();
      if (has === null) return { ok: false, message: getMessages().setup.accountsUnchecked };
      // Tracking attaches to an account, so one is asked for first if there is none.
      go(has ? "trackingSetup" : "account");
      return { ok: true };
    }, () => {});
  }

  function pickCountry(code: string) {
    setCountry(code);
    // The defaults follow the country until the person picks their own.
    setCurrency(currencyForCountry(code));
    setTimezone(timezoneForCountry(code));
  }

  /** The last page before the style: Automatic Tracking, where this phone can do it. */
  const camp: Step = hasTracking ? "tracking" : "ready";
  const BACK: Partial<Record<Step, Step>> = {
    phone: "name",
    preferences: "phone",
    intent: "preferences",
    lock: "preferences",
    ready: lockShown && !lock.enabled ? "lock" : "preferences",
    tracking: "ready",
    account: "tracking",
    trackingSetup: "tracking",
    style: camp,
    plans: style.offer ? "style" : camp,
    wallets: camp,
  };
  const previous = BACK[step];
  // The name comes right after the email is confirmed, so the account already exists: going back
  // from here means leaving setup, which signs out. Nothing typed so far is lost.
  const leave = () =>
    Alert.alert(m.setup.leaveTitle, m.setup.leaveMessage, [
      { text: m.setup.stay, style: "cancel" },
      { text: m.setup.leave, style: "destructive", onPress: () => void signOut() },
    ]);
  const back = busy ? undefined : previous ? () => go(previous) : step === "name" ? leave : undefined;
  useHardwareBack(back);

  // A hook, so it is called on every screen and keeps what was typed when going back.
  const phoneScreen = usePhoneStep({ country, copy: m.steps.phone, busy, run, onSaved: setSavedPhone, onDone: () => go("preferences"), onReauth: () => void signOut() });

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
      primary: { label: copy.cta, loading: busy, disabled: !firstName.trim(), onPress: () => void run(async () => {
        const result = await saveProfile({ firstName, lastName, countryCode: country, locale });
        // Optional, and can be set later in Profile, so it never holds anyone back.
        if (result.ok && userId && genderAsked.current) await saveGender(userId, gender).catch(() => {});
        return result.ok ? avatar.save(firstName, lastName) : result;
      }, () => go("phone")) },
      hint: m.setup.nameHint,
      children: (
        <>
          <JourneyField label={t.firstName} value={firstName} onChangeText={setFirstName} editable={!busy} autoCapitalize="words" autoComplete="given-name" textContentType="givenName" returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => lastNameField.current?.focus()} />
          <JourneyField ref={lastNameField} label={t.lastName} returnKeyType="done" value={lastName} onChangeText={setLastName} editable={!busy} autoCapitalize="words" autoComplete="family-name" textContentType="familyName" />
          <Chips
            label={m.account.profile.gender}
            options={[{ value: "male", label: m.account.profile.genders.male }, { value: "female", label: m.account.profile.genders.female }]}
            value={gender ?? ""}
            // A second tap takes the answer back.
            onChange={(next) => { genderAsked.current = true; setGender(next === gender ? null : (next as Gender)); }}
          />
          {gender ? <SetupAvatar state={avatar} gender={gender} name={[firstName, lastName].filter(Boolean).join(" ")} busy={busy} /> : null}
          <Picked label={t.country} options={COUNTRIES} value={country} onChange={pickCountry} />
          <Chips label={m.common.language} options={LOCALES} value={locale} onChange={(next) => setLocale(next)} />
        </>
      ),
    };
  } else if (step === "phone") {
    screen = phoneScreen;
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
      primary: { label: m.common.continue, loading: busy || plans.checking || style.checking, onPress: () => (hasTracking ? go("tracking") : onward()) },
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
    screen = {
      // It shares camp's place on the path, which carries no mark.
      need: null,
      title: t.accountTitle,
      subtitle: t.accountSub,
      primary: {
        label: t.addAccount,
        loading: busy,
        onPress: () => void run(() => createFirstAccount({ name: accountName, provider: "mtn_momo", currency: "RWF" }), () => go("trackingSetup")),
      },
      secondary: { label: t.skipForNow, onPress: onward },
      children: <JourneyField label={t.accountName} value={accountName} onChangeText={setAccountName} editable={!busy} autoCapitalize="words" maxLength={60} help={t.accountHelp} />,
    };
  } else if (step === "tracking") {
    return <TrackingStep busy={busy} problem={problem} onBack={() => go("ready")} onStart={() => void startTracking()} onSkip={onward} />;
  } else if (step === "trackingSetup") {
    return <TrackingSetupStep onBack={() => go("tracking")} onDone={onward} />;
  } else if (step === "style") {
    return <ChooseStyle onBack={() => go(camp)} onDone={plansNext} />;
  } else if (step === "plans") {
    // Closing the plans, with the X or "Continue with Free", goes on to the wallets.
    return <Paywall setup={{ onBack: () => go(style.offer ? "style" : camp), onDone: async () => { setPlansDone(true); go("wallets"); return null; } }} />;
  } else {
    return (
      <WalletsStep
        busy={busy}
        problem={problem}
        onBack={() => go(camp)}
        onDone={(unread) => void run(() => complete(unread), () => {})}
        onSeePlans={plans.offer ? () => go("plans") : undefined}
      />
    );
  }

  return (
    <JourneyFrame step={place} progress={place} onBack={back} title={screen.title} subtitle={screen.subtitle} primary={screen.primary} secondary={screen.secondary} need={screen.need} hint={screen.hint}>
      {screen.children}
      <Problem>{problem}</Problem>
    </JourneyFrame>
  );
}

/** Back on the first setup step: the account exists, so leaving setup signs out. English, for tests. */
export const LEAVE_SETUP = { title: en.setup.leaveTitle, message: en.setup.leaveMessage, stay: en.setup.stay, leave: en.setup.leave } as const;
