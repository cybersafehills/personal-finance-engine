import { Screen, ScreenHeader } from "@/components/ds";
import { useCreditPackStore } from "@/features/credits/AppleCreditsSession";
import { BuyCredits } from "@/features/credits/BuyCredits";
import { CreditsView } from "@/features/credits/CreditsView";

// OneLedger Credits. Reached from More only when the server says credits are on. Buy credits shows
// only on iOS when packs are on sale.
export default function CreditsScreen() {
  const packs = useCreditPackStore();
  return (
    <Screen>
      <ScreenHeader title="Credits" />
      <CreditsView buy={(refresh) => <BuyCredits store={packs} onBought={refresh} />} />
    </Screen>
  );
}
