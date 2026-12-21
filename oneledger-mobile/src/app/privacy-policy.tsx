import { router } from "expo-router";

import { ListGroup, ListRow } from "@/components/ds";
import { PRIVACY_POLICY } from "@/features/legal/content";
import { LegalScreen } from "@/features/legal/LegalScreen";
import { useMessages } from "@/i18n/messages";

export default function PrivacyPolicy() {
  const t = useMessages().account.legal;
  return (
    <LegalScreen document={PRIVACY_POLICY}>
      <ListGroup>
        <ListRow role="link" icon="sliders" label={t.choices} hint={t.choicesHint} onPress={() => router.push("/privacy-choices")} />
      </ListGroup>
    </LegalScreen>
  );
}
