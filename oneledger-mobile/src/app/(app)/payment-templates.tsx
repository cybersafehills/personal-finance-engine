import { router } from "expo-router";
import { useCallback } from "react";

import { FoldFigure } from "@/components/brand/FoldFigure";
import { Button, EmptyState, ListGroup, ListRow, Screen, ScreenHeader, SkeletonRows } from "@/components/ds";
import { getPaymentTemplates, paymentTypeLabel, templateUsable } from "@/features/pay/activity";
import { useQuery } from "@/hooks/useQuery";
import { formatRwf } from "@/lib/money";
import { useMessages } from "@/i18n/messages";
import { serverText } from "@/features/pay/server-text";

// Your saved payment templates, as on the web's /pay/templates. Using one fills
// the Pay form (the amount is a starting point you can change); nothing is sent.
// Templates for bills, electricity, airtime and government payments are kept but
// can't be filled in here.
export default function PaymentTemplates() {
  const m = useMessages().pay;
  const load = useCallback(() => getPaymentTemplates(), []);
  const { data, loading, error, refresh } = useQuery(load);

  return (
    <Screen>
      <ScreenHeader title={m.templates.title} />
      {loading && !data ? (
        <SkeletonRows count={5} label={m.common.loading} />
      ) : error && !data ? (
        <EmptyState title={serverText(error)} action={<Button label={m.common.tryAgain} variant="secondary" onPress={refresh} />} />
      ) : data && data.length === 0 ? (
        <EmptyState variant="setup" illustration={<FoldFigure pose="seated" height={104} />} title={m.templates.emptyTitle} description={m.templates.emptyBody} />
      ) : (
        <ListGroup>
          {(data ?? []).map((t) => {
            const usable = templateUsable(t);
            const amount = t.defaultAmountMinor ? ` · ${formatRwf(t.defaultAmountMinor)}` : "";
            return (
              <ListRow
                key={t.id}
                icon="copy"
                label={t.name}
                hint={usable ? `${paymentTypeLabel(t.type)}${amount}` : `${paymentTypeLabel(t.type)} · ${m.templates.unusable}`}
                onPress={usable ? () => router.push({ pathname: "/pay-new", params: { type: t.type, template: t.id } }) : undefined}
              />
            );
          })}
        </ListGroup>
      )}
    </Screen>
  );
}
