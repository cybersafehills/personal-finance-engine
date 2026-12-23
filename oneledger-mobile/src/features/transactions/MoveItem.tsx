import { useState } from "react";
import { View } from "react-native";

import { Button, Text } from "@/components/ds";
import { useMessages } from "@/i18n/messages";
import { formatDateTime } from "@/lib/kigali-time";
import { space } from "@/theme/tokens";

import { formatRowAmount } from "./display";
import { answerMove, MoveError, undoMove, type Move } from "./moves";

// One pair: from which wallet to which, how much and when, with the person's
// choices. The pair is named in each button's spoken label, because a list
// holds several identical buttons.
export function MoveItem({ move, canChange, onChanged }: { move: Move; canChange: boolean; onChanged: () => void }) {
  const t = useMessages().activity.moves;
  const [busy, setBusy] = useState<"mark" | "dismiss" | "undo" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const pair = t.fromTo(move.out.wallet, move.in.wallet);

  async function run(kind: "mark" | "dismiss" | "undo", work: () => Promise<void>) {
    if (busy) return;
    setBusy(kind);
    setProblem(null);
    try {
      await work();
      onChanged();
    } catch (e) {
      setProblem(e instanceof MoveError ? e.message : t.saveFailed);
    } finally {
      setBusy(null);
    }
  }

  return (
    <View style={{ gap: space[2] }}>
      <Text variant="bodyStrong">{pair}</Text>
      <Text variant="label" tabular>{formatRowAmount(move.amountMinor, move.currency)}</Text>
      <Text variant="caption" color="textMuted">
        {t.when(formatDateTime(move.out.occurredAt), formatDateTime(move.in.occurredAt))}
      </Text>
      {problem ? (
        <Text variant="label" color="attention" accessibilityRole="alert">
          {problem}
        </Text>
      ) : null}
      {!canChange ? null : move.linkId ? (
        <Button
          label={t.undo}
          accessibilityLabel={t.undoNamed(pair)}
          variant="secondary"
          fullWidth
          loading={busy === "undo"}
          onPress={() => run("undo", () => undoMove(move.linkId!))}
        />
      ) : (
        <>
          <Button
            label={t.mark}
            accessibilityLabel={t.markNamed(pair)}
            fullWidth
            loading={busy === "mark"}
            disabled={busy === "dismiss"}
            onPress={() => run("mark", () => answerMove(move, "linked"))}
          />
          <Button
            label={t.notMove}
            accessibilityLabel={t.notMoveNamed(pair)}
            variant="ghost"
            fullWidth
            loading={busy === "dismiss"}
            disabled={busy === "mark"}
            onPress={() => run("dismiss", () => answerMove(move, "dismissed"))}
          />
        </>
      )}
    </View>
  );
}
