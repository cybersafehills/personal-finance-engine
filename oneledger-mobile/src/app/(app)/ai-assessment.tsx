import { Screen, ScreenHeader } from "@/components/ds";
import { AiAssessmentFlow } from "@/features/ai-assessment/AiAssessmentFlow";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";

// On-demand AI assessment (paid, credits only). Reached from More only when the server says it is
// on. Keyed by Space so a Space switch starts a fresh request with a fresh token.
export default function AiAssessmentScreen() {
  const { activeId } = useActiveSpace();
  return (
    <Screen>
      <ScreenHeader title="Assess my finances" />
      <AiAssessmentFlow key={activeId ?? "personal"} />
    </Screen>
  );
}
