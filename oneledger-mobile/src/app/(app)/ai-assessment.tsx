import { Screen, ScreenHeader } from "@/components/ds";
import { AiAssessmentFlow } from "@/features/ai-assessment/AiAssessmentFlow";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { useMessages } from "@/i18n";

// On-demand AI assessment (paid, credits only). Reached from More only when the server says it is
// on. Keyed by Space so a Space switch starts a fresh request with a fresh token.
export default function AiAssessmentScreen() {
  const { activeId } = useActiveSpace();
  const m = useMessages().paid;
  return (
    <Screen>
      <ScreenHeader title={m.ai.title} />
      <AiAssessmentFlow key={activeId ?? "personal"} />
    </Screen>
  );
}
