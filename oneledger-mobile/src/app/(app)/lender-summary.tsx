import { Screen, ScreenHeader } from "@/components/ds";
import { LenderSummaryFlow } from "@/features/lender-summary/LenderSummaryFlow";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { useMessages } from "@/i18n";

// Lender summary (paid, credits only). Reached from More only when the server says it is on.
// Keyed by Space so a Space switch starts a fresh request with a fresh token.
export default function LenderSummaryScreen() {
  const { activeId } = useActiveSpace();
  const m = useMessages().paid;
  return (
    <Screen>
      <ScreenHeader title={m.lender.title} />
      <LenderSummaryFlow key={activeId ?? "personal"} />
    </Screen>
  );
}
