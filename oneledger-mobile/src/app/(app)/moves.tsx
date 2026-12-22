import { useCallback } from "react";

import { Button, Card, EmptyState, Screen, ScreenHeader, SkeletonRows, Text } from "@/components/ds";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { MoveItem } from "@/features/transactions/MoveItem";
import { loadMoves, MoveError, type Move } from "@/features/transactions/moves";
import { useQuery } from "@/hooks/useQuery";
import { getMessages, useMessages } from "@/i18n/messages";
import { space } from "@/theme/tokens";

// Likely moves between the person's own wallets, to confirm or refuse, and the
// answers already given, to undo. The web's /transactions/transfers page.
export default function Moves() {
  const msg = useMessages();
  const t = msg.activity.moves;
  const { active, activeId } = useActiveSpace();
  const load = useCallback(async () => {
    if (!activeId) throw new MoveError(getMessages().activity.moves.saveFailed);
    return loadMoves(activeId);
  }, [activeId]);
  const { data, loading, error, refresh } = useQuery(load);
  const canChange = active?.role === "owner";

  const list = (title: string, moves: Move[], note?: string) => (
    <Card style={{ gap: space[4] }}>
      <Text variant="heading" accessibilityRole="header">{title}</Text>
      {note ? <Text variant="label" color="textMuted">{note}</Text> : null}
      {moves.map((move) => (
        <MoveItem key={`${move.out.id}:${move.in.id}`} move={move} canChange={canChange} onChanged={refresh} />
      ))}
    </Card>
  );

  return (
    <Screen>
      <ScreenHeader title={t.title} subtitle={t.subtitle} />
      {data ? (
        <>
          {canChange ? null : <Text variant="label" color="textSecondary">{t.ownerOnly}</Text>}
          {list(t.suggested, data.suggested, data.suggested.length ? undefined : t.noneSuggested)}
          {list(t.done, data.marked, data.marked.length ? undefined : t.noneDone)}
          {data.refused.length ? list(t.refused, data.refused, t.refusedHelp) : null}
        </>
      ) : loading ? (
        <SkeletonRows count={3} label={t.loading} />
      ) : (
        <EmptyState
          title={error ?? msg.common.tryAgain}
          action={<Button label={msg.common.tryAgain} variant="secondary" onPress={refresh} />}
        />
      )}
    </Screen>
  );
}
