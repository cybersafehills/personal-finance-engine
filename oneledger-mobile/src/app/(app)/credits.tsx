import { Screen, ScreenHeader } from "@/components/ds";
import { CreditsView } from "@/features/credits/CreditsView";

// OneLedger Credits. Reached from More only when the server says credits are on.
export default function CreditsScreen() {
  return (
    <Screen>
      <ScreenHeader title="Credits" />
      <CreditsView />
    </Screen>
  );
}
