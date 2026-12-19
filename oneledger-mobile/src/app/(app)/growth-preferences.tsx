import { useCallback, useState } from "react";
import { View } from "react-native";
import { Button, Card, Screen, Text } from "@/components/ds";
import { OptionRow } from "@/features/onboarding/OptionRow";
import { STEPS, atChoiceLimit, optionsFor, reconcileAnswers, toggleChoice, type Answers } from "@/features/growth/flow";
import { loadGrowthProfile, saveGrowthProfile } from "@/features/growth/profile";
import { useQuery } from "@/hooks/useQuery";
import { useMessages } from "@/i18n";
import type { GrowthProfile } from "../../../../web/shared/growth-profile";

export default function GrowthPreferences() {
  const query = useQuery(useCallback(() => loadGrowthProfile(), []));
  const [draft, setDraft] = useState<GrowthProfile | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const profile = draft ?? query.data;
  const m = useMessages();
  async function save() {
    if (!profile || busy) return;
    setBusy(true); setNotice(null);
    try { await saveGrowthProfile(profile); setNotice("Your preferences are saved. Your subscription has not changed."); }
    catch { setNotice("Couldn't save your preferences. Try again."); }
    finally { setBusy(false); }
  }
  return <Screen contentStyle={{ gap: 16, padding: 20 }}>
    <Text variant="title" accessibilityRole="header">Your goals and preferences</Text>
    <Text color="textSecondary">These choices guide suggestions. They never create accounts, move money or change your subscription.</Text>
    {query.loading ? <Text>Loading your preferences…</Text> : null}
    {query.error ? <><Text accessibilityRole="alert">{query.error}</Text><Button label="Try again" onPress={query.refresh} /></> : null}
    {!query.loading && !profile ? <Text>You have no saved onboarding preferences yet.</Text> : null}
    {profile ? <>
      {STEPS.filter(step => step.answer).map(step => <Card key={step.id} style={{ gap: 8 }}>
        <Text variant="heading">{step.title}</Text>
        {step.maxChoices ? <Text variant="caption" color="textSecondary">{m.questions.chooseUpTo(step.maxChoices)}</Text> : null}
        {optionsFor(step, profile.answers.intent).map(option => {
          const value = profile.answers[step.answer!];
          const selected = Array.isArray(value) ? value.includes(option.id) : value === option.id;
          const full = Array.isArray(value) && atChoiceLimit(step, value);
          return <OptionRow multiple={step.kind === "multi"} key={option.id} label={option.label} selected={selected} disabled={busy || (full && !selected)} onPress={() => {
            const next = step.kind === "single" ? option.id : toggleChoice(step, Array.isArray(value) ? value : [], option.id);
            setDraft({ ...profile, answers: reconcileAnswers({ ...profile.answers, [step.answer!]: next } as Answers) });
          }} />;
        })}
      </Card>)}
      <View><OptionRow multiple label="Share product usage to help improve onboarding" selected={profile.analyticsConsent} onPress={() => setDraft({ ...profile, analyticsConsent: !profile.analyticsConsent })} />
      <Text variant="caption" color="textMuted">Optional. Turning this off deletes collected onboarding events and stops future collection.</Text></View>
      <Button label="Save preferences" loading={busy} onPress={() => void save()} />
    </> : null}
    {notice ? <Text accessibilityRole="alert">{notice}</Text> : null}
  </Screen>;
}
