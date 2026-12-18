import { Screen, ScreenHeader } from "@/components/ds";
import { LenderSummaryFlow } from "@/features/lender-summary/LenderSummaryFlow";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";

// Lender summary (paid, credits only). Reached from More only when the server says it is on.
// Keyed by Space so a Space switch starts a fresh request with a fresh token.
export default function LenderSummaryScreen() {
  const { activeId } = useActiveSpace();
  return (
    <Screen>
      <ScreenHeader title="Lender summary" />
      <LenderSummaryFlow key={activeId ?? "personal"} />
    </Screen>
  );
}
