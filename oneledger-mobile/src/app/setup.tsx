import { useState } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";

import { Button, Chip, Screen, Text, TextField } from "@/components/ds";
import { setAfterSetupRoute } from "@/features/onboarding/after-setup";
import { COUNTRIES, CURRENCIES, INTENTS, LOCALES, TIMEZONES, currencyForCountry, timezoneForCountry } from "@/features/onboarding/options";
import { completeSetup, saveIntent, savePreferences, saveProfile } from "@/features/onboarding/service";
import { useSetupGate } from "@/features/onboarding/SetupGate";
import { makeStyles } from "@/theme/ThemeProvider";
import { radii, space } from "@/theme/tokens";

type Step = "profile" | "preferences" | "intent" | "tracking";

// The account questions, in the app: name, country and language, then currency and time
// zone, then how it will be used, then (on iPhone) the optional Automatic Tracking step
// with its Skip. Saved with the same database functions as the web's setup, step by step,
// so closing the app midway resumes at the first unfinished question.
export default function Setup() {
  const styles = useStyles();
  const gate = useSetupGate();
  const saved = gate.state;
  const hasTracking = Platform.OS === "ios";
  const steps: Step[] = hasTracking ? ["profile", "preferences", "intent", "tracking"] : ["profile", "preferences", "intent"];
  const [index, setIndex] = useState(saved?.step === "preferences" ? 1 : 0);
  const step = steps[index];

  const [firstName, setFirstName] = useState(saved?.firstName ?? "");
  const [lastName, setLastName] = useState(saved?.lastName ?? "");
  const [country, setCountry] = useState(saved?.countryCode ?? "RW");
  const [locale, setLocale] = useState(saved?.locale === "fr" ? "fr" : "en");
  const [currency, setCurrency] = useState(saved?.currency ?? currencyForCountry(saved?.countryCode ?? "RW"));
  const [timezone, setTimezone] = useState(saved?.timezone ?? timezoneForCountry(saved?.countryCode ?? "RW"));
  const [zones, setZones] = useState(false);
  const [intent, setIntent] = useState<string>("personal");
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

  const next = () => setIndex((i) => Math.min(i + 1, steps.length - 1));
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

  return (
    <Screen edges={["top", "left", "right", "bottom"]} contentStyle={styles.content}>
      <View style={styles.bar} accessibilityRole="progressbar" accessibilityLabel={`Step ${index + 1} of ${steps.length}`}>
        {steps.map((s, i) => <View key={s} style={[styles.seg, i <= index && styles.segOn, s === "tracking" && i <= index && styles.segUrgent]} />)}
      </View>
      <View style={styles.top}>
        {index > 0 ? <Button label="Back" variant="ghost" size="sm" onPress={() => { setProblem(null); setIndex(index - 1); }} /> : <View />}
        <Text variant="caption" color="textMuted">Step {index + 1} of {steps.length}{step === "tracking" ? " · optional" : ""}</Text>
      </View>

      {step === "profile" ? (
        <>
          <Text variant="title" accessibilityRole="header">What should we call you?</Text>
          <Text color="textSecondary">A few basics help OneLedger set up your personal financial space.</Text>
          <TextField label="First name" value={firstName} onChangeText={setFirstName} autoCapitalize="words" autoComplete="given-name" textContentType="givenName" returnKeyType="next" />
          <TextField label="Last name (optional)" value={lastName} onChangeText={setLastName} autoCapitalize="words" autoComplete="family-name" textContentType="familyName" />
          <Text variant="label" color="textSecondary">Country</Text>
          <View style={styles.chips}>{COUNTRIES.map((c) => <Chip key={c.value} label={c.label} selected={country === c.value} onPress={() => pickCountry(c.value)} />)}</View>
          <Text variant="label" color="textSecondary">Language</Text>
          <View style={styles.chips}>{LOCALES.map((l) => <Chip key={l.value} label={l.label} selected={locale === l.value} onPress={() => setLocale(l.value)} />)}</View>
          {problem ? <Text variant="label" color="attention" accessibilityRole="alert">{problem}</Text> : null}
          <View style={styles.grow} />
          <Button label="Continue" fullWidth loading={busy} onPress={() => run(() => saveProfile({ firstName, lastName, countryCode: country, locale }), next)} />
        </>
      ) : null}

      {step === "preferences" ? (
        <>
          <Text variant="title" accessibilityRole="header">How should your money read?</Text>
          <Text color="textSecondary">You can change these later in Settings.</Text>
          <Text variant="label" color="textSecondary">Currency</Text>
          <View style={styles.chips}>{CURRENCIES.map((c) => <Chip key={c} label={c} selected={currency === c} onPress={() => setCurrency(c)} />)}</View>
          <Text variant="label" color="textSecondary">Time zone</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Change time zone" onPress={() => setZones((z) => !z)} style={styles.zoneRow}>
            <Text variant="bodyStrong">{TIMEZONES.find((z) => z.value === timezone)?.label ?? timezone}</Text>
            <Text variant="label" color="accent">{zones ? "Done" : "Change"}</Text>
          </Pressable>
          {zones ? <View style={styles.chips}>{TIMEZONES.map((z) => <Chip key={z.value} label={z.label} selected={timezone === z.value} onPress={() => { setTimezone(z.value); setZones(false); }} />)}</View> : null}
          {problem ? <Text variant="label" color="attention" accessibilityRole="alert">{problem}</Text> : null}
          <View style={styles.grow} />
          <Button label="Continue" fullWidth loading={busy} onPress={() => run(() => savePreferences({ currency, timezone, locale }), next)} />
        </>
      ) : null}

      {step === "intent" ? (
        <>
          <Text variant="title" accessibilityRole="header">How will you use OneLedger?</Text>
          <Text color="textSecondary">This shapes what you see. You can change it later.</Text>
          <View style={styles.options}>
            {INTENTS.map((o) => (
              <Pressable key={o.value} accessibilityRole="radio" accessibilityState={{ selected: intent === o.value }} accessibilityLabel={`${o.label}. ${o.help}`} onPress={() => setIntent(o.value)} style={[styles.option, intent === o.value && styles.optionOn]}>
                <Text variant="bodyStrong">{o.label}</Text>
                <Text variant="label" color="textSecondary">{o.help}</Text>
              </Pressable>
            ))}
          </View>
          {problem ? <Text variant="label" color="attention" accessibilityRole="alert">{problem}</Text> : null}
          <View style={styles.grow} />
          <Button label={hasTracking ? "Continue" : "Finish"} fullWidth loading={busy} onPress={() => run(() => saveIntent(intent), hasTracking ? next : () => finish(null))} />
        </>
      ) : null}

      {step === "tracking" ? (
        <>
          <View style={styles.badge}><Text variant="caption" color="attention">Optional · takes about 2 minutes</Text></View>
          <Text variant="title" accessibilityRole="header">Track your mobile money automatically</Text>
          <Text color="textSecondary">See what you send and receive without adding each transaction yourself.</Text>
          <View style={styles.list}>
            {["Add the OneLedger shortcut", "Turn on the automation", "Send a test message"].map((t, i) => (
              <View key={t} style={styles.listRow}>
                <View style={styles.num}><Text variant="caption" color="onSolid">{i + 1}</Text></View>
                <Text variant="bodyStrong" style={{ flex: 1 }}>{t}</Text>
              </View>
            ))}
          </View>
          {problem ? <Text variant="label" color="attention" accessibilityRole="alert">{problem}</Text> : null}
          <View style={styles.grow} />
          <Button label="Set up Automatic Tracking" variant="urgent" fullWidth loading={busy} onPress={() => finish("/shortcuts")} />
          <Button label="Skip for now" variant="ghost" fullWidth disabled={busy} onPress={() => finish(null)} />
        </>
      ) : null}
    </Screen>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  content: { flexGrow: 1, paddingHorizontal: space[6], paddingBottom: space[4], gap: space[3] },
  bar: { flexDirection: "row", gap: 5, marginTop: space[2] },
  seg: { flex: 1, height: 5, borderRadius: 3, backgroundColor: colors.borderSubtle },
  segOn: { backgroundColor: colors.accentSolid },
  segUrgent: { backgroundColor: colors.moneyRequestSolid },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 36 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  zoneRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: space[4], borderRadius: radii.control, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.borderSubtle },
  options: { gap: space[3] },
  option: { padding: space[4], gap: 2, borderRadius: radii.control, backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.borderSubtle },
  optionOn: { borderColor: colors.accentSolid, backgroundColor: colors.accentBg },
  badge: { alignSelf: "flex-start", paddingHorizontal: space[3], paddingVertical: 4, borderRadius: 999, backgroundColor: colors.moneyRequestBg },
  list: { gap: space[2] },
  listRow: { flexDirection: "row", alignItems: "center", gap: space[3], padding: space[3], borderRadius: radii.control, backgroundColor: colors.surface },
  num: { width: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: colors.moneyRequestSolid },
  grow: { flexGrow: 1 },
}));
