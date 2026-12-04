import { View } from "react-native";
import { Text } from "@/components/ds/Text";
import { formatRwf } from "@/lib/money";
import type { SaveOnOffer } from "@/features/save-on/types";
import { space } from "@/theme/tokens";

/** A readable check immediately before handing an instruction to another app. */
export function PaymentCheck({ receiver, name, account, amount, offer }: { receiver: string; name: string; account: string | null; amount: number; offer: SaveOnOffer | null }) {
  const fee = offer?.singleFeeMinor;
  return <View style={{ gap: space[1] }} accessibilityRole="summary">
    <Text variant="bodyStrong">Check before continuing</Text>
    <Text variant="label" selectable>{`Receiver: ${receiver}${name.trim() ? ` · ${name.trim()} (name supplied, not verified)` : ""}`}</Text>
    <Text variant="label">{`Amount: ${formatRwf(amount)}${account ? ` · From: ${account}` : ""}`}</Text>
    <Text variant="caption" color="textSecondary">
      {fee && offer.feeBasis !== "none" ? `${offer.feeBasis === "verified_tariff" ? "Published transfer fee" : "Published fee ceiling"}: ${formatRwf(Number(fee))}. Check the final fee with your provider.` : "Fee not verified here. Check the receiver and final fee on your provider's confirmation screen."}
    </Text>
    <Text variant="caption" color="textSecondary">Opening the dialer does not confirm payment. OneLedger never asks for your PIN.</Text>
  </View>;
}
