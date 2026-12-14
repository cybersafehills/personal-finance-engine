import { router } from "expo-router";
import { Linking, View } from "react-native";

import { Button, Screen, Text } from "@/components/ds";
import { PRIVACY_EMAIL, type LegalDocument } from "./content";

/** A legal page read inside the app, with a way to write to us and to the companion page. */
export function LegalScreen({ document, other }: {
  document: LegalDocument;
  other: { label: string; route: "/privacy-policy" | "/privacy-choices" };
}) {
  return (
    <Screen contentStyle={{ gap: 24 }}>
      <View style={{ gap: 4 }}>
        <Text variant="title" accessibilityRole="header">{document.title}</Text>
        <Text variant="label" color="textMuted">Last updated: {document.updated}</Text>
      </View>
      {document.sections.map((section) => (
        <View key={section.title ?? "intro"} style={{ gap: 8 }}>
          {section.title ? <Text variant="heading" accessibilityRole="header">{section.title}</Text> : null}
          {section.blocks.map((block, index) =>
            block.kind === "paragraph" ? (
              <Text key={index}>{block.text}</Text>
            ) : (
              <View key={index} style={{ flexDirection: "row", gap: 8 }}>
                <Text accessibilityElementsHidden importantForAccessibility="no">•</Text>
                <Text style={{ flex: 1 }}>
                  {block.term ? <Text variant="bodyStrong">{block.term}</Text> : null}
                  {block.text}
                </Text>
              </View>
            ),
          )}
        </View>
      ))}
      <View style={{ gap: 8 }}>
        <Button label={`Email ${PRIVACY_EMAIL}`} variant="secondary" fullWidth
          onPress={() => void Linking.openURL(`mailto:${PRIVACY_EMAIL}`).catch(() => undefined)} />
        <Button label={other.label} variant="ghost" fullWidth onPress={() => router.push(other.route)} />
      </View>
    </Screen>
  );
}
