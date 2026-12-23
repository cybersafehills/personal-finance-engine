import { router } from "expo-router";
import { useCallback } from "react";

import { Button, Card, Text } from "@/components/ds";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { useQuery } from "@/hooks/useQuery";
import { useMessages } from "@/i18n/messages";
import { space } from "@/theme/tokens";

import { MoveItem } from "./MoveItem";
import { loadMovesFor } from "./moves";

// On an entry's page: the move it is part of, with undo, or the entries it may
// pair with. Shows nothing for an ordinary entry or when the check fails (it
// needs a connection), and nothing is ever marked without a tap.
export function MoveCard({ transactionId }: { transactionId: string }) {
  const t = useMessages().activity.moves;
  const { spaces } = useActiveSpace();
  const load = useCallback(() => loadMovesFor(transactionId), [transactionId]);
  const { data, refresh } = useQuery(load);
  if (!data) return null;
  const { marked, suggested } = data;
  const moves = marked ? [marked] : suggested;
  if (moves.length === 0) return null;
  const canChange = spaces.find((s) => s.id === moves[0].workspaceId)?.role === "owner";
  // Someone who can't answer the question is not asked it.
  if (!marked && !canChange) return null;

  return (
    <Card style={{ gap: space[3] }}>
      <Text variant="caption" color="textMuted" accessibilityRole="header">
        {t.cardTitle}
      </Text>
      <Text variant="label" color="textSecondary">
        {marked ? t.marked : t.maybe}
      </Text>
      {moves.map((move) => (
        <MoveItem key={`${move.out.id}:${move.in.id}`} move={move} canChange={canChange} onChanged={refresh} />
      ))}
      {marked ? (
        <Button
          label={t.openOther}
          variant="ghost"
          fullWidth
          onPress={() =>
            router.push({
              pathname: "/transaction/[id]",
              params: { id: marked.out.id === transactionId ? marked.in.id : marked.out.id },
            })
          }
        />
      ) : null}
    </Card>
  );
}
