import { getMessages, useMessages } from "@/i18n/messages";
import { View } from "react-native";
import { FoldFigure } from "@/components/brand/FoldFigure";
import { Button, Card, Text } from "@/components/ds";
import { DismissButton } from "@/features/banners/DismissButton";
import { usePromptsQuiet } from "@/features/prompts/prompt-queue";
import { useGuides } from "./context";
import type { GuideId } from "./model";
/**
 * "Show me around", offered by the page it is about, until it is used or closed. Covers nothing.
 * Never on Home (the first thing people see stays calm), and never for a different page.
 */
export function GuideSuggestion({ id, enabled = true }: { id: GuideId; enabled?: boolean }) {
  const guides = useGuides();
  const t = useMessages().insights.guides;
  // Never while something else is opening by itself.
  const quiet = usePromptsQuiet();
  const ready = guides?.ready && !guides.active && quiet;
  if (!guides || !ready || !enabled || !guides.coversPage(id) || guides.state.progress[id] || guides.state.dismissed.includes(id)) return null;
  const guide = guides.definitions.find(g => g.id === id)!;
  return <Card style={{ padding: 14, gap: 6 }}>
    <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}>
      <FoldFigure pose="guide" height={56} enter />
      <View style={{ flex: 1, gap: 4 }}>
        <Text variant="bodyStrong">{guide.title}</Text><Text variant="label" color="textMuted">{t.lookAround}</Text>
      </View>
      <DismissButton label={getMessages().insights.banners.suggestion} onPress={() => guides.dismissSuggestion(id)} style={{ marginTop: -10, marginRight: -10 }} />
    </View>
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}><Button label={t.showMe} size="sm" onPress={() => guides.start(id, false, true)}/><Button label={t.notNow} size="sm" variant="ghost" onPress={() => guides.dismissSuggestion(id)}/></View>
  </Card>;
}
