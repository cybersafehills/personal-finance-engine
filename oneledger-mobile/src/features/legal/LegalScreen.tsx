import type { ReactNode } from "react";
import { Linking, View } from "react-native";

import { Button, Screen, Text } from "@/components/ds";
import { PRIVACY_EMAIL, type LegalDocument } from "./content";
import { useMessages } from "@/i18n/messages";

/** A legal page read inside the app, with a way to write to us. `children` sits right under the title. */
// The document itself stays in English; only the page's own words are translated.
export function LegalScreen({ document, email = PRIVACY_EMAIL, children }: { document: LegalDocument; email?: string; children?: ReactNode }) {
  const t = useMessages().account.legal;
  return (
    <Screen contentStyle={{ gap: 24 }}>
      <View style={{ gap: 4 }}>
        <Text variant="title" accessibilityRole="header">{document.title}</Text>
        <Text variant="label" color="textMuted">{t.updated(document.updated)}</Text>
      </View>
      {children}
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
        <Button label={t.email(email)} variant="secondary" fullWidth
          onPress={() => void Linking.openURL(`mailto:${email}`).catch(() => undefined)} />
      </View>
    </Screen>
  );
}
