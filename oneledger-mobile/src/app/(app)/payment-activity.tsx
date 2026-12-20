import { router } from "expo-router";
import { useCallback } from "react";

import { FoldFigure } from "@/components/brand/FoldFigure";
import { Button, EmptyState, ListGroup, ListRow, Screen, ScreenHeader, SkeletonRows } from "@/components/ds";
import { getPaymentActivity, paymentHint } from "@/features/pay/activity";
import { useQuery } from "@/hooks/useQuery";
import { formatDateTime } from "@/lib/kigali-time";
import { formatRwf } from "@/lib/money";
import { useMessages } from "@/i18n/messages";
import { serverText } from "@/features/pay/server-text";

// The payments you prepared from OneLedger and where each one stands, as on the
// web's /pay/activity. A prepared payment is only a draft until your provider
// confirms it, so nothing here ever says "paid".
export default function PaymentActivity() {
  const m = useMessages().pay;
  const load = useCallback(() => getPaymentActivity(), []);
  const { data, loading, error, refresh } = useQuery(load);

  return (
    <Screen>
      <ScreenHeader title={m.activity.title} />
      {loading && !data ? (
        <SkeletonRows count={5} label={m.common.loading} />
      ) : error && !data ? (
        <EmptyState title={serverText(error)} action={<Button label={m.common.tryAgain} variant="secondary" onPress={refresh} />} />
      ) : data && data.length === 0 ? (
        <EmptyState variant="setup" illustration={<FoldFigure pose="seated" height={104} />} title={m.activity.emptyTitle} description={m.activity.emptyBody} action={<Button label={m.activity.openPay} variant="secondary" onPress={() => router.push("/pay-sheet")} />} />
      ) : (
        <ListGroup>
          {(data ?? []).map((p) => (
            <ListRow
              key={p.id}
              icon="send"
              label={p.recipient}
              hint={`${paymentHint(p)} · ${formatDateTime(p.createdAt)}`}
              value={p.currency === "RWF" ? formatRwf(p.amountMinor) : `${p.currency} ${p.amountMinor}`}
              a11yLabel={`${p.recipient}, ${paymentHint(p)}`}
              onPress={() => router.push({ pathname: "/pay/[id]", params: { id: p.id } })}
            />
          ))}
        </ListGroup>
      )}
    </Screen>
  );
}
