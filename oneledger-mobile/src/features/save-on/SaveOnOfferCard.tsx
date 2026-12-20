import { View } from "react-native";

import { Button, Card, Text } from "@/components/ds";
import { space } from "@/theme/tokens";
import { useMessages } from "@/i18n/messages";

import { FeeSummary } from "./FeeSummary";

import { rwf } from "./format";
import type { SaveOnOffer } from "./types";

/**
 * The suggestion shown under the amount. It only describes the offer the server
 * computed; the parts are never taken from here when the split is started.
 *
 * Wording rule: a capacity split says why (the amount is above the network's limit for
 * one transfer); a fee-saving split shows the source of the fee table. Neither presents
 * a split as a way around anything.
 */
export function SaveOnOfferCard({
  offer,
  busy,
  onAccept,
  onLearnMore,
}: {
  offer: SaveOnOffer;
  busy: boolean;
  onAccept: () => void;
  onLearnMore?: () => void;
}) {
  const m = useMessages();
  const words = m.planning.saveOn;
  const n = offer.parts.length;
  const capacity = offer.kind === "capacity";
  const exact = offer.feeBasis === "verified_tariff";
  const first = offer.parts[0]?.feeMinor ?? null;
  return (
    <Card style={{ gap: space[2] }} accessibilityLabel={m.planning.labelled(words.name, capacity ? words.capacityTitle : words.savingTitle)}>
      <Text variant="caption" color="accent">
        {words.name.toUpperCase()}
      </Text>
      <Text variant="bodyStrong">{capacity ? words.capacityTitle : words.savingTitle}</Text>
      <Text variant="label" color="textSecondary">
        {capacity
          ? words.capacityBody(rwf(offer.capacityMinor ?? "0"), rwf(offer.totalMinor), n)
          : words.savingBody(rwf(offer.totalMinor), n)}
      </Text>

      {!capacity && offer.singleFeeMinor && offer.plannedFeeMinor && offer.savingsMinor ? (
        <FeeSummary oneFeeMinor={offer.singleFeeMinor} partsFeeMinor={offer.plannedFeeMinor} keepMinor={offer.savingsMinor} parts={n} />
      ) : null}

      <View style={{ gap: space[1] }}>
        {offer.parts.map((p) => (
          <Text key={p.index} variant="label" tabular>
            {words.partRow(p.index, rwf(p.amountMinor))}
            {p.feeMinor !== null ? `  ·  ${(capacity && !exact ? words.partFeeUpTo : words.partFee)(rwf(p.feeMinor))}` : ""}
          </Text>
        ))}
      </View>

      {!capacity ? (
        <Text variant="bodyStrong">{words.effort(n)}</Text>
      ) : null}
      <Button label={busy ? words.working : words.accept(n)} fullWidth loading={busy} onPress={onAccept} />
      {!capacity ? (
        <Text variant="caption" color="textMuted">
          {words.keepOne}
        </Text>
      ) : null}
      {capacity && offer.plannedFeeMinor !== null && first !== null ? (
        <Text variant="caption" color="textSecondary">
          {(exact ? words.capacityFeeExact : words.capacityFee)(rwf(offer.plannedFeeMinor), rwf(first))}
        </Text>
      ) : null}
      {capacity ? (
        <Text variant="caption" color="textSecondary">
          {words.limitsNote}
        </Text>
      ) : null}
      {offer.source ? (
        <Text variant="caption" color="textMuted">
          {m.planning.labelled(words.source, offer.source.label)}
          {offer.source.asOf ? words.verified(offer.source.asOf.slice(0, 10)) : ""}
        </Text>
      ) : null}

      {onLearnMore ? <Button label={words.learnMore} variant="ghost" fullWidth onPress={onLearnMore} /> : null}
    </Card>
  );
}
