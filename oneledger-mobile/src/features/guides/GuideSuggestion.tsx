import { getMessages, useMessages } from "@/i18n/messages";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { FoldFigure } from "@/components/brand/FoldFigure";
import { Button, Card, Text } from "@/components/ds";
import { DismissButton } from "@/features/banners/DismissButton";
import { usePromptsQuiet } from "@/features/prompts/prompt-queue";
import { useGuides } from "./context";
import type { GuideId } from "./model";
/** One non-blocking invitation per session, only after the real data is ready. */
export function GuideSuggestion({ id, enabled = true }: { id: GuideId; enabled?: boolean }) {
  const guides = useGuides();
  const [offered, setOffered] = useState(false);
  const t = useMessages().insights.guides;
  const claim = guides?.claimSuggestion;
  // Never while something else is opening by itself.
  const quiet = usePromptsQuiet();
  const ready = guides?.ready && !guides.active && quiet;
  useEffect(() => { if (!enabled || !ready || !claim) return; const timer = setTimeout(() => setOffered(claim(id)), 0); return () => clearTimeout(timer); }, [enabled, ready, claim, id]);
  if (!guides || !ready || !enabled || !offered || guides.state.progress[id] || guides.state.dismissed.includes(id)) return null;
  const guide = guides.definitions.find(g => g.id === id)!;
  return <Card style={{ padding: 14, gap: 6 }}>
    <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}>
      <FoldFigure pose="guide" height={56} enter />
      <View style={{ flex: 1, gap: 4 }}>
        <Text variant="bodyStrong">{guide.title}</Text><Text variant="label" color="textMuted">{t.wantPointer(guide.description)}</Text>
      </View>
      <DismissButton label={getMessages().insights.banners.suggestion} onPress={() => guides.dismissSuggestion(id)} style={{ marginTop: -10, marginRight: -10 }} />
    </View>
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}><Button label={t.showMe} size="sm" onPress={() => guides.start(id)}/><Button label={t.notNow} size="sm" variant="ghost" onPress={() => guides.dismissSuggestion(id)}/></View>
  </Card>;
}
