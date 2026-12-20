import { useCallback, useState } from "react";
import { View } from "react-native";
import { Button, Card, Screen, Text } from "@/components/ds";
import { OptionRow } from "@/features/onboarding/OptionRow";
import { STEPS, atChoiceLimit, optionsFor, reconcileAnswers, toggleChoice, type Answers } from "@/features/growth/flow";
import { emptyGrowthProfile, loadGrowthProfile, saveGrowthProfile } from "@/features/growth/profile";
import { useSessionUserId } from "@/features/auth/SessionProvider";
import { useQuery } from "@/hooks/useQuery";
import { lookup, useMessages } from "@/i18n/messages";
import type { GrowthProfile } from "../../../../web/shared/growth-profile";

export default function GrowthPreferences() {
  const all = useMessages();
  const m = all.growth.growth;
  const userId = useSessionUserId();
  const query = useQuery(useCallback(() => loadGrowthProfile(userId), [userId]));
  const [draft, setDraft] = useState<GrowthProfile | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  // Nothing saved (onboarding was skipped): start from blank choices so they can still be set.
  const blank = !query.loading && !query.error && !query.data && userId ? emptyGrowthProfile(userId) : null;
  const profile = draft ?? query.data ?? blank;
  async function save() {
    if (!profile || busy) return;
    setBusy(true); setNotice(null);
    try { await saveGrowthProfile(profile); setNotice(m.saved); }
    catch { setNotice(m.saveFailed); }
    finally { setBusy(false); }
  }
  return <Screen contentStyle={{ gap: 16, padding: 20 }}>
    <Text variant="title" accessibilityRole="header">{m.prefsTitle}</Text>
    <Text color="textSecondary">{m.prefsSub}</Text>
    {query.loading ? <Text>{m.prefsLoading}</Text> : null}
    {query.error ? <><Text accessibilityRole="alert">{query.error}</Text><Button label={all.common.tryAgain} onPress={query.refresh} /></> : null}
    {blank && !draft ? <Text color="textSecondary">{all.growth.growthPrefs.skipped}</Text> : null}
    {profile ? <>
      {STEPS.filter(step => step.answer).map(step => <Card key={step.id} style={{ gap: 8 }}>
        <Text variant="heading">{lookup(m.stepTitles, step.id) ?? step.title}</Text>
        {step.maxChoices ? <Text variant="caption" color="textSecondary">{all.questions.chooseUpTo(step.maxChoices)}</Text> : null}
        {optionsFor(step, profile.answers.intent).map(option => {
          const value = profile.answers[step.answer!];
          const selected = Array.isArray(value) ? value.includes(option.id) : value === option.id;
          const full = Array.isArray(value) && atChoiceLimit(step, value);
          return <OptionRow multiple={step.kind === "multi"} key={option.id} label={lookup(m.options, option.id) ?? option.label} selected={selected} disabled={busy || (full && !selected)} onPress={() => {
            const next = step.kind === "single" ? option.id : toggleChoice(step, Array.isArray(value) ? value : [], option.id);
            setDraft({ ...profile, answers: reconcileAnswers({ ...profile.answers, [step.answer!]: next } as Answers) });
          }} />;
        })}
      </Card>)}
      <View><OptionRow multiple label={m.shareUsage} selected={profile.analyticsConsent} onPress={() => setDraft({ ...profile, analyticsConsent: !profile.analyticsConsent })} />
      <Text variant="caption" color="textMuted">{m.turningOff}</Text></View>
      <Button label={m.savePrefs} loading={busy} onPress={() => void save()} />
    </> : null}
    {notice ? <Text accessibilityRole="alert">{notice}</Text> : null}
  </Screen>;
}
