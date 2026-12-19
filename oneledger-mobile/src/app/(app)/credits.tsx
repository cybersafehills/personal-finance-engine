import { Screen, ScreenHeader } from "@/components/ds";
import { useCreditPackStore } from "@/features/credits/AppleCreditsSession";
import { BuyCredits } from "@/features/credits/BuyCredits";
import { CreditsView } from "@/features/credits/CreditsView";
import { useMessages } from "@/i18n";

// OneLedger Credits. Reached from More only when the server says credits are on. Buy credits shows
// only on iOS when packs are on sale.
export default function CreditsScreen() {
  const packs = useCreditPackStore();
  const m = useMessages().paid;
  return (
    <Screen>
      <ScreenHeader title={m.credits.title} />
      <CreditsView buy={(refresh) => <BuyCredits store={packs} onBought={refresh} />} />
    </Screen>
  );
}
