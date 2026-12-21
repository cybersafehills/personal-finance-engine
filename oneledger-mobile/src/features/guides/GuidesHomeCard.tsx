import { getMessages, useMessages } from "@/i18n/messages";
import { router } from "expo-router";
import { useEffect } from "react";
import { View } from "react-native";
import { useStylePickerStatus } from "@/features/app-experience/stylePicker";
import { FoldFigure } from "@/components/brand/FoldFigure";
import { Button, Card, Text } from "@/components/ds";
import { DismissButton } from "@/features/banners/DismissButton";
import { GUIDE_REVISION } from "./definitions";
import { useGuides } from "./context";
export function GuidesHomeCard({ loaded }: { loaded: boolean }) {
  const guides = useGuides();
  const consider = guides?.considerWelcome;
  const t = useMessages().insights.guides;
  // The style choice comes first on a new account; the welcome tour waits for it.
  const picker = useStylePickerStatus();
  useEffect(() => { if (loaded && picker === "done") consider?.(); }, [loaded, picker, consider]);
  if (!guides?.ready || (guides.state.progress.orientation?.status === "completed" && guides.state.progress.orientation.revision === GUIDE_REVISION) || guides.state.dismissed.includes("orientation")) return null;
  return <Card style={{ padding: 16, gap: 8 }}>
    <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}>
      <FoldFigure pose="guide" height={64} />
      <View style={{ flex: 1, gap: 4 }}>
        <Text variant="bodyStrong">{t.goodPlace}</Text>
        <Text variant="label" color="textMuted">{t.goodPlaceBody}</Text>
      </View>
      <DismissButton label={getMessages().insights.banners.introCard} onPress={() => guides.dismissSuggestion("orientation")} style={{ marginTop: -10, marginRight: -10 }} />
    </View>
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      <Button label={guides.state.progress.orientation?.status === "paused" ? t.resumeIntro : t.showEssentials} onPress={() => guides.start("orientation")}/>
      <Button label={t.allGuides} variant="ghost" onPress={() => router.push("/guides")}/>
    </View>
  </Card>;
}
