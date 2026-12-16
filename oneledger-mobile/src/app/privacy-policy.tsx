import { router } from "expo-router";

import { ListGroup, ListRow } from "@/components/ds";
import { PRIVACY_POLICY } from "@/features/legal/content";
import { LegalScreen } from "@/features/legal/LegalScreen";

export default function PrivacyPolicy() {
  return (
    <LegalScreen document={PRIVACY_POLICY}>
      <ListGroup>
        <ListRow role="link" icon="sliders" label="Privacy choices" hint="Delete your account, get a copy of your data, or turn optional features off." onPress={() => router.push("/privacy-choices")} />
      </ListGroup>
    </LegalScreen>
  );
}
