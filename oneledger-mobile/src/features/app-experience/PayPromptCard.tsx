import { useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { FadeIn, FadeOut, ReduceMotion } from "react-native-reanimated";

import { Button, Card, Text } from "@/components/ds";
import { useSession } from "@/features/auth/SessionProvider";
import type { PayConfig } from "@/features/pay/types";
import { makeStyles } from "@/theme/ThemeProvider";
import { hitSlopFor, CONTROL_HEIGHT, space } from "@/theme/tokens";

import { APP_EXPERIENCE_COPY, payPromptEligible } from "../../../../web/shared/app-experience";
import { recordDiscovery } from "./discovery";
import { ExperienceMorph } from "./ExperienceMorph";
import { decidePayPrompt, hidePayPrompt, recordPayPrompt, usePayPrompt } from "./payPrompt";
import { saveAccountExperience, useExperienceSnapshot } from "./store";

const COPY = APP_EXPERIENCE_COPY.payPrompt;

type Phase = "ask" | "tried" | "switchedBack";

/**
 * "Want OneLedger to open on Pay?" - offered at the top of the Pay sheet now
 * and then (at most once a week, for one month; payPromptEligible decides),
 * never to someone who has already chosen an experience. It never blocks the
 * sheet: every Pay action stays usable below it.
 *  - Try it: switches this person to Express on all their devices, with
 *    "Switch back to Classic" right there.
 *  - Close: hides it until the next weekly slot.
 *  - No thanks: never suggested again (and the other App Experience
 *    reminders stop too), on every device.
 */
export function PayPromptCard({ config }: { config: Partial<PayConfig> }) {
  const styles = useStyles();
  const { session } = useSession();
  const userId = session?.user.id ?? null;
  const prompt = usePayPrompt();
  const snap = useExperienceSnapshot();
  const [phase, setPhase] = useState<Phase>("ask");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  const featureEnabled = config.appExperience === true;
  const payAvailable = config.pay === true;
  const alreadyChosen = snap.account !== null || snap.device !== "account";
  const ready = !!userId && prompt.loaded && prompt.userId === userId && snap.loaded && snap.userId === userId;

  useEffect(() => {
    if (!ready || !userId || prompt.decision) return;
    decidePayPrompt(userId, payPromptEligible(prompt.record, { featureEnabled, payAvailable, alreadyChosen, now: Date.now() }));
  }, [ready, userId, prompt.decision, prompt.record, featureEnabled, payAvailable, alreadyChosen]);

  if (prompt.decision !== "shown" || !userId) return null;

  const tryIt = async () => {
    setBusy(true);
    setError(false);
    const ok = await saveAccountExperience(userId, "express");
    setBusy(false);
    if (!ok) return setError(true);
    setPhase("tried");
    void recordPayPrompt(userId, "completed");
    void recordDiscovery(userId, "completed");
  };
  const switchBack = async () => {
    setBusy(true);
    setError(false);
    const ok = await saveAccountExperience(userId, "classic");
    setBusy(false);
    if (!ok) return setError(true);
    setPhase("switchedBack");
  };
  const close = () => {
    hidePayPrompt();
    if (phase === "ask") void recordPayPrompt(userId, "deferred");
  };
  const noThanks = () => {
    hidePayPrompt();
    void recordPayPrompt(userId, "dismissed");
    void recordDiscovery(userId, "dismissed");
  };

  return (
    <Animated.View entering={FadeIn.duration(200).reduceMotion(ReduceMotion.System)} exiting={FadeOut.duration(150).reduceMotion(ReduceMotion.System)}>
      <Card style={styles.card}>
        {phase === "ask" ? (
          <>
            <View style={styles.row}>
              <ExperienceMorph />
              <View style={styles.text}>
                <Text variant="bodyStrong" accessibilityRole="header">{COPY.title}</Text>
                <Text color="textSecondary">{COPY.body}</Text>
              </View>
            </View>
            {error ? <Text color="attention" accessibilityRole="alert">{COPY.error}</Text> : null}
            <View style={styles.actions}>
              <Button size="sm" label={COPY.tryIt} loading={busy} onPress={() => void tryIt()} />
              <Button size="sm" variant="secondary" label={COPY.close} disabled={busy} onPress={close} />
            </View>
            <Pressable accessibilityRole="button" hitSlop={hitSlopFor(CONTROL_HEIGHT.sm)} disabled={busy} onPress={noThanks} style={styles.noThanks}>
              <Text variant="caption" color="textMuted" style={styles.underline}>{COPY.noThanks}</Text>
            </Pressable>
          </>
        ) : (
          <View accessibilityLiveRegion="polite" style={styles.done}>
            <Text>{phase === "tried" ? COPY.tried : COPY.switchedBack}</Text>
            {error ? <Text color="attention" accessibilityRole="alert">{COPY.error}</Text> : null}
            <View style={styles.actions}>
              {phase === "tried" ? (
                <Button size="sm" variant="secondary" label={COPY.switchBack} loading={busy} onPress={() => void switchBack()} />
              ) : null}
              <Button size="sm" variant="ghost" label={COPY.close} disabled={busy} onPress={close} />
            </View>
          </View>
        )}
      </Card>
    </Animated.View>
  );
}

const useStyles = makeStyles(() =>
  StyleSheet.create({
    card: { gap: space[3] },
    row: { flexDirection: "row", alignItems: "flex-start", gap: space[3] },
    text: { flex: 1, gap: space[1] },
    actions: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
    noThanks: { alignSelf: "flex-start", minHeight: CONTROL_HEIGHT.sm, justifyContent: "center" },
    underline: { textDecorationLine: "underline" },
    done: { gap: space[2] },
  }),
);
