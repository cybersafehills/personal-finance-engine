import { router } from "expo-router";
import { useCallback } from "react";

import { Button, EmptyState, ListGroup, ListRow, Screen, ScreenHeader, SkeletonRows } from "@/components/ds";
import { displayName, formatRowAmount } from "@/features/transactions/display";
import { listVoided, voidReasonLabel } from "@/features/transactions/void";
import { useQuery } from "@/hooks/useQuery";
import { useMessages } from "@/i18n/messages";
import { formatDateTime } from "@/lib/kigali-time";

// Transactions someone removed: kept as a record, counted nowhere. Opening one
// shows who removed it and lets it be put back.
export default function VoidedTransactions() {
  const msg = useMessages();
  const t = msg.activity.voiding;
  const load = useCallback(() => listVoided(), []);
  const { data, loading, error, refresh } = useQuery(load);
  return (
    <Screen>
      <ScreenHeader title={t.listTitle} subtitle={t.listSubtitle} />
      {loading && !data ? (
        <SkeletonRows count={4} label={msg.common.loading} />
      ) : !data ? (
        <EmptyState title={error ?? t.listFailed} action={<Button label={msg.common.tryAgain} variant="secondary" onPress={refresh} />} />
      ) : data.length === 0 ? (
        <EmptyState title={t.listEmpty} />
      ) : (
        <ListGroup>
          {data.map((row) => (
            <ListRow
              key={row.id}
              label={displayName(row)}
              hint={`${formatRowAmount(row.amount_rwf, row.currency)} · ${formatDateTime(row.occurred_at)} · ${voidReasonLabel(row.void_reason)}`}
              onPress={() => router.push({ pathname: "/transaction/[id]", params: { id: row.id } })}
            />
          ))}
        </ListGroup>
      )}
    </Screen>
  );
}
