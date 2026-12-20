import { useMessages } from "@/i18n/messages";
import { useIsFocused } from "expo-router";
import { useContext, useEffect, useState, type RefObject } from "react";
import { Modal, Pressable, StyleSheet, View, useWindowDimensions, type ViewInstance } from "react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import Animated, { FadeIn, FadeOut, ReduceMotion } from "react-native-reanimated";

import { Button, Card, Text } from "@/components/ds";
import { useSessionUserId } from "@/features/auth/SessionProvider";
import { useGuides } from "@/features/guides/context";
import type { PayConfig } from "@/features/pay/types";
import { makeStyles } from "@/theme/ThemeProvider";
import { hitSlopFor, CONTROL_HEIGHT, space } from "@/theme/tokens";

import { payPromptEligible } from "../../../../web/shared/app-experience";
import { recordDiscovery } from "./discovery";
import { ExperienceMorph } from "./ExperienceMorph";
import { decidePayPrompt, hidePayPrompt, recordPayPrompt, usePayPrompt } from "./payPrompt";
import { saveAccountExperience, useExperienceSnapshot } from "./store";

type Phase = "ask" | "tried" | "switchedBack";

/**
 * "Want OneLedger to open on Pay?" - now and then (at most once a week, for
 * one month; payPromptEligible decides), never to someone who has already
 * chosen an experience. It pops up in front of the Pay screen: nothing on the
 * screen moves, and the receiver box, amount and keypad stay in view behind a
 * light dim until it is answered or closed. Tapping the dim or Back counts as
 * Close. `anchor` (the receiver box) places it just below that box; without
 * it, it sits a little above the middle. It shows only while its own screen is
 * in front, so a page opened from a link or an alert is never underneath it.
 * A guide that visits Pay has that visit to itself: both are Modals, and iOS
 * shows only one, so the suggestion waits, unrecorded, for the next visit.
 *  - Try it: switches this person to Express on all their devices, with
 *    "Switch back to Classic" right there.
 *  - Close: hides it until the next weekly slot.
 *  - No thanks: never suggested again (and the other App Experience
 *    reminders stop too), on every device.
 */
export function PayPromptCard({ config, anchor }: { config: Partial<PayConfig>; anchor?: RefObject<ViewInstance | null> }) {
  const styles = useStyles();
  const COPY = useMessages().insights.experience.payPrompt;
  const userId = useSessionUserId();
  const prompt = usePayPrompt();
  const snap = useExperienceSnapshot();
  const [phase, setPhase] = useState<Phase>("ask");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [cardHeight, setCardHeight] = useState(0);
  const [anchorY, setAnchorY] = useState<number | null>(null);
  const [placed, setPlaced] = useState(!anchor);
  const focused = useIsFocused();
  const guideActive = useGuides()?.active === true;
  const [guidedVisit, setGuidedVisit] = useState(guideActive);
  if (guideActive && !guidedVisit) setGuidedVisit(true);
  const { height } = useWindowDimensions();
  const insets = useContext(SafeAreaInsetsContext) ?? { top: 0, bottom: 0, left: 0, right: 0 };

  const featureEnabled = config.appExperience === true;
  const payAvailable = config.pay === true;
  const alreadyChosen = snap.account !== null || snap.device !== "account";
  const ready = !!userId && prompt.loaded && prompt.userId === userId && snap.loaded && snap.userId === userId;

  useEffect(() => {
    if (!ready || !userId || prompt.decision || guidedVisit) return;
    decidePayPrompt(userId, payPromptEligible(prompt.record, { featureEnabled, payAvailable, alreadyChosen, now: Date.now() }));
  }, [ready, userId, prompt.decision, prompt.record, featureEnabled, payAvailable, alreadyChosen, guidedVisit]);

  if (prompt.decision !== "shown" || !userId || !focused || guidedVisit) return null;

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

  // Measured once the pop-up is up: while the screen is still opening, its header is not counted yet.
  // Again when the card changes size, because Try it adds the balance line and moves the box down.
  const place = () => {
    anchor?.current?.measureInWindow((_x, y, _w, h) => { if (h > 0) setAnchorY(y + h); });
    setPlaced(true);
  };
  // Below the anchor when it fits, never off the bottom of the screen.
  const lowest = Math.max(insets.top + space[3], height - insets.bottom - space[4] - cardHeight);
  const top = Math.min(anchorY != null ? anchorY + space[3] : height * 0.28, lowest);

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onShow={place} onRequestClose={busy ? () => {} : close}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={COPY.close}
        disabled={busy}
        onPress={close}
        style={[StyleSheet.absoluteFill, styles.scrim]}
      />
      <View testID="pay-prompt-place" pointerEvents="box-none" style={[styles.place, { top, opacity: placed ? 1 : 0 }]} onLayout={(e) => { setCardHeight(e.nativeEvent.layout.height); if (placed) place(); }}>
        <Animated.View entering={FadeIn.duration(200).reduceMotion(ReduceMotion.System)} exiting={FadeOut.duration(150).reduceMotion(ReduceMotion.System)}>
          <Card accessibilityViewIsModal style={[styles.card, styles.raised]}>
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
      </View>
    </Modal>
  );
}

const useStyles = makeStyles(() =>
  StyleSheet.create({
    card: { gap: space[3] },
    raised: { shadowColor: "#000", shadowOpacity: 0.22, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 12 },
    scrim: { backgroundColor: "rgba(0,0,0,0.28)" },
    place: { position: "absolute", left: space[4], right: space[4] },
    row: { flexDirection: "row", alignItems: "flex-start", gap: space[3] },
    text: { flex: 1, gap: space[1] },
    actions: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
    noThanks: { alignSelf: "flex-start", minHeight: CONTROL_HEIGHT.sm, justifyContent: "center" },
    underline: { textDecorationLine: "underline" },
    done: { gap: space[2] },
  }),
);
