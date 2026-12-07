import { useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button, Text, TextField } from "@/components/ds";
import { captureSupported } from "@/features/capture/capture";
import { setAfterSetupRoute } from "@/features/onboarding/after-setup";
import { COUNTRIES, CURRENCIES, INTENTS, LOCALES, TIMEZONES, currencyForCountry, timezoneForCountry } from "@/features/onboarding/options";
import { OptionRow, OptionTile, Segmented } from "@/features/onboarding/OptionRow";
import { ACCOUNT_PROVIDERS, completeSetup, createFirstAccount, hasAccount, saveIntent, savePreferences, saveProfile } from "@/features/onboarding/service";
import { useSetupGate } from "@/features/onboarding/SetupGate";
import { listPairableAccounts } from "@/features/pairing/pairing";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { radii, space } from "@/theme/tokens";

type Step = "profile" | "preferences" | "intent" | "tracking" | "account";

// What the tracking step promises, per phone. Android only recognises MTN MoMo messages.
const ANDROID_TRACKING = {
  route: "/connect",
  steps: ["See what OneLedger reads", "Connect this phone", "Turn on notification access"],
  providers: ACCOUNT_PROVIDERS.filter((p) => p.value === "mtn_momo"),
  accountTitle: "Add your MTN MoMo account",
  accountHelp: "Tracking on this phone reads MTN MoMo messages. You can add other accounts later.",
};
const IOS_TRACKING = {
  route: "/shortcuts",
  steps: ["Add the OneLedger shortcut", "Turn on the automation", "Send a test message"],
  providers: ACCOUNT_PROVIDERS,
  accountTitle: "Which account are your messages for?",
  accountHelp: "Tracking attaches to one account. Add it now; you can add more later.",
};

/** Whether there is an account tracking can attach to; null when it can't be read. */
async function hasTrackableAccount(): Promise<boolean | null> {
  if (!captureSupported) return hasAccount();
  const result = await listPairableAccounts().catch(() => null);
  return result?.ok ? result.accounts.length > 0 : null;
}

// The account questions, in the app, on a white page like the website: name, country and
// language; currency and time zone; how it will be used; then, on phones that can track, the
// optional Automatic Tracking step with its Skip. Choosing to set tracking up when there is no
// account it can use yet asks for one first. Each step is saved as it
// goes, so closing the app midway resumes at the first unfinished question.
/** Holds a spinner while the app learns where this person is, so the form always starts from what is saved. */
export default function Setup() {
  const styles = useStyles();
  const { colors } = useTheme();
  const gate = useSetupGate();
  if (gate.loading) {
    return (
      <SafeAreaView style={styles.safe} edges={["top", "left", "right", "bottom"]}>
        <View style={styles.center}><ActivityIndicator color={colors.textPrimary} accessibilityLabel="Loading" /></View>
      </SafeAreaView>
    );
  }
  return <SetupForm />;
}

function SetupForm() {
  const styles = useStyles();
  const gate = useSetupGate();
  const saved = gate.state;
  const hasTracking = Platform.OS === "ios" || captureSupported;
  const tracking = captureSupported ? ANDROID_TRACKING : IOS_TRACKING;
  const progress: Step[] = hasTracking ? ["profile", "preferences", "intent", "tracking"] : ["profile", "preferences", "intent"];
  const [step, setStep] = useState<Step>(saved?.step === "preferences" ? "preferences" : "profile");
  const index = Math.max(0, progress.indexOf(step === "account" ? "tracking" : step));

  const [firstName, setFirstName] = useState(saved?.firstName ?? "");
  const [lastName, setLastName] = useState(saved?.lastName ?? "");
  const [country, setCountry] = useState(saved?.countryCode ?? "RW");
  const [locale, setLocale] = useState<string>(saved?.locale === "fr" ? "fr" : "en");
  const [currency, setCurrency] = useState(saved?.currency ?? currencyForCountry(saved?.countryCode ?? "RW"));
  const [timezone, setTimezone] = useState(saved?.timezone ?? timezoneForCountry(saved?.countryCode ?? "RW"));
  const [zones, setZones] = useState(false);
  const [intent, setIntent] = useState<string>("personal");
  const [provider, setProvider] = useState<string>("mtn_momo");
  const [accountName, setAccountName] = useState<string>(ACCOUNT_PROVIDERS[0].name);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(work: () => Promise<{ ok: true } | { ok: false; message: string }>, then: () => void | Promise<void>) {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    const result = await work();
    if (!result.ok) {
      setBusy(false);
      return setProblem(result.message);
    }
    await then();
    setBusy(false);
  }

  const go = (next: Step) => { setProblem(null); setStep(next); };
  const finish = (route: string | null) => run(completeSetup, async () => {
    setAfterSetupRoute(route);
    // The gate learns the questions are done and the app takes over.
    await gate.refresh();
  });

  function pickCountry(code: string) {
    setCountry(code);
    // The defaults follow the country until the person picks their own.
    setCurrency(currencyForCountry(code));
    setTimezone(timezoneForCountry(code));
  }

  /** "Set up Automatic Tracking": tracking attaches to an account, so one is asked for first if there is none. */
  async function startTracking() {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    const has = await hasTrackableAccount();
    setBusy(false);
    if (has === false) return go("account");
    await finish(tracking.route);
  }

  function pickProvider(value: string) {
    const next = ACCOUNT_PROVIDERS.find((p) => p.value === value)!;
    // The suggested name follows the kind until the person has typed their own.
    if (ACCOUNT_PROVIDERS.some((p) => p.name === accountName)) setAccountName(next.name);
    setProvider(value);
  }

  const backTo: Step | null = step === "preferences" ? "profile" : step === "intent" ? "preferences" : step === "tracking" ? "intent" : step === "account" ? "tracking" : null;

  return (
    <SafeAreaView style={styles.safe} edges={["top", "left", "right", "bottom"]}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={styles.head}>
          <View style={styles.bar} accessibilityRole="progressbar" accessibilityLabel={`Step ${index + 1} of ${progress.length}`}>
            {progress.map((s, i) => <View key={s} style={[styles.seg, i <= index && (s === "tracking" ? styles.segUrgent : styles.segOn)]} />)}
          </View>
          <View style={styles.top}>
            {backTo ? <Button label="Back" variant="ghost" size="sm" onPress={() => go(backTo)} /> : <View />}
            <Text variant="caption" color="textMuted">Step {index + 1} of {progress.length}{step === "tracking" || step === "account" ? " · optional" : ""}</Text>
          </View>
        </View>

        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}>
          {step === "profile" ? (
            <>
              <Text variant="title" accessibilityRole="header">What should we call you?</Text>
              <Text color="textSecondary">A few basics help OneLedger set up your personal financial space.</Text>
              <TextField label="First name" value={firstName} onChangeText={setFirstName} autoCapitalize="words" autoComplete="given-name" textContentType="givenName" returnKeyType="next" />
              <TextField label="Last name (optional)" value={lastName} onChangeText={setLastName} autoCapitalize="words" autoComplete="family-name" textContentType="familyName" />
              <Text variant="label" color="textSecondary" style={styles.group}>Country</Text>
              <View style={styles.list} accessibilityRole="radiogroup" accessibilityLabel="Country">
                {COUNTRIES.map((c) => <OptionRow key={c.value} label={c.label} selected={country === c.value} onPress={() => pickCountry(c.value)} />)}
              </View>
              <Text variant="label" color="textSecondary" style={styles.group}>Language</Text>
              <Segmented label="Language" options={LOCALES} value={locale} onChange={setLocale} />
            </>
          ) : null}

          {step === "preferences" ? (
            <>
              <Text variant="title" accessibilityRole="header">How should your money read?</Text>
              <Text color="textSecondary">You can change these later in Settings.</Text>
              <Text variant="label" color="textSecondary" style={styles.group}>Currency</Text>
              <View style={styles.tiles} accessibilityRole="radiogroup" accessibilityLabel="Currency">
                {CURRENCIES.map((c) => <OptionTile key={c} label={c} selected={currency === c} onPress={() => setCurrency(c)} />)}
              </View>
              <Text variant="label" color="textSecondary" style={styles.group}>Time zone</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Change time zone" accessibilityState={{ expanded: zones }} onPress={() => setZones((z) => !z)} style={styles.zoneRow}>
                <Text variant="bodyStrong" style={styles.flex}>{TIMEZONES.find((z) => z.value === timezone)?.label ?? timezone}</Text>
                <Text variant="label" color="accent">{zones ? "Close" : "Change"}</Text>
              </Pressable>
              {zones ? (
                <View style={styles.list} accessibilityRole="radiogroup" accessibilityLabel="Time zone">
                  {TIMEZONES.map((z) => <OptionRow key={z.value} label={z.label} selected={timezone === z.value} onPress={() => { setTimezone(z.value); setZones(false); }} />)}
                </View>
              ) : null}
            </>
          ) : null}

          {step === "intent" ? (
            <>
              <Text variant="title" accessibilityRole="header">How will you use OneLedger?</Text>
              <Text color="textSecondary">This shapes what you see. You can change it later.</Text>
              <View style={styles.list} accessibilityRole="radiogroup" accessibilityLabel="How you will use OneLedger">
                {INTENTS.map((o) => <OptionRow key={o.value} label={o.label} help={o.help} selected={intent === o.value} onPress={() => setIntent(o.value)} />)}
              </View>
            </>
          ) : null}

          {step === "tracking" ? (
            <>
              <View style={styles.badge}><Text variant="caption" style={styles.badgeText}>Optional · takes about 2 minutes</Text></View>
              <Text variant="title" accessibilityRole="header">Track your mobile money automatically</Text>
              <Text color="textSecondary">See what you send and receive without adding each transaction yourself.</Text>
              <View style={styles.list}>
                {tracking.steps.map((t, i) => (
                  <View key={t} style={styles.stepRow}>
                    <View style={styles.num}><Text variant="caption" color="onSolid">{i + 1}</Text></View>
                    <Text variant="bodyStrong" style={styles.flex}>{t}</Text>
                  </View>
                ))}
              </View>
            </>
          ) : null}

          {step === "account" ? (
            <>
              <Text variant="title" accessibilityRole="header">{tracking.accountTitle}</Text>
              <Text color="textSecondary">{tracking.accountHelp}</Text>
              <View style={styles.list} accessibilityRole="radiogroup" accessibilityLabel="Kind of account">
                {tracking.providers.map((p) => <OptionRow key={p.value} label={p.label} selected={provider === p.value} onPress={() => pickProvider(p.value)} />)}
              </View>
              <TextField label="Account name" value={accountName} onChangeText={setAccountName} autoCapitalize="words" maxLength={60} help={`Money in ${currency}.`} />
            </>
          ) : null}

          {problem ? <Text variant="label" color="attention" accessibilityRole="alert" accessibilityLiveRegion="polite">{problem}</Text> : null}
        </ScrollView>

        <View style={styles.footer}>
          {step === "profile" ? <Button label="Continue" fullWidth loading={busy} onPress={() => run(() => saveProfile({ firstName, lastName, countryCode: country, locale }), () => go("preferences"))} /> : null}
          {step === "preferences" ? <Button label="Continue" fullWidth loading={busy} onPress={() => run(() => savePreferences({ currency, timezone, locale }), () => go("intent"))} /> : null}
          {step === "intent" ? <Button label={hasTracking ? "Continue" : "Finish"} fullWidth loading={busy} onPress={() => run(() => saveIntent(intent), hasTracking ? () => go("tracking") : () => finish(null))} /> : null}
          {step === "tracking" ? (
            <>
              <Button label="Set up Automatic Tracking" variant="urgent" fullWidth loading={busy} onPress={() => void startTracking()} />
              <Button label="Skip for now" variant="ghost" fullWidth disabled={busy} onPress={() => void finish(null)} />
            </>
          ) : null}
          {step === "account" ? (
            <>
              <Button label="Add account and continue" variant="urgent" fullWidth loading={busy} onPress={() => run(() => createFirstAccount({ name: accountName, provider, currency }), () => finish(tracking.route))} />
              <Button label="Skip for now" variant="ghost" fullWidth disabled={busy} onPress={() => void finish(null)} />
            </>
          ) : null}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.surface },
  flex: { flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  head: { paddingHorizontal: space[6], paddingTop: space[2], gap: space[1] },
  bar: { flexDirection: "row", gap: 5 },
  seg: { flex: 1, height: 5, borderRadius: 3, backgroundColor: colors.borderSubtle },
  segOn: { backgroundColor: colors.textPrimary },
  segUrgent: { backgroundColor: colors.moneyRequestSolid },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 40 },
  content: { paddingHorizontal: space[6], paddingTop: space[3], paddingBottom: space[6], gap: space[3], maxWidth: 560, width: "100%", alignSelf: "center" },
  group: { marginTop: space[2] },
  list: { gap: space[2] },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  zoneRow: { flexDirection: "row", alignItems: "center", gap: space[3], minHeight: 60, paddingHorizontal: space[4], borderRadius: radii.card, borderWidth: 1.5, borderColor: colors.borderSubtle, backgroundColor: colors.surface },
  // Dark orange text on a pale orange pill: readable, and the same orange as the button below.
  badge: { alignSelf: "flex-start", paddingHorizontal: space[3], paddingVertical: 6, borderRadius: 999, backgroundColor: colors.moneyRequestBg },
  badgeText: { color: colors.moneyRequest },
  stepRow: { flexDirection: "row", alignItems: "center", gap: space[3], padding: space[4], borderRadius: radii.card, backgroundColor: colors.background },
  num: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: colors.moneyRequestSolid },
  footer: { paddingHorizontal: space[6], paddingTop: space[3], paddingBottom: space[2], gap: space[1], borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.borderSubtle, backgroundColor: colors.surface, maxWidth: 560, width: "100%", alignSelf: "center" },
}));
