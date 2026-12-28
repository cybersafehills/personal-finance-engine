import { router } from "expo-router";

import { ListGroup, ListRow } from "@/components/ds";
import { CONTACT_EMAIL, TERMS_OF_USE } from "@/features/legal/content";
import { LegalScreen } from "@/features/legal/LegalScreen";
import { useMessages } from "@/i18n/messages";

export default function TermsOfUse() {
  const m = useMessages();
  return (
    <LegalScreen document={TERMS_OF_USE} email={CONTACT_EMAIL}>
      <ListGroup>
        <ListRow role="link" icon="file-text" label={m.common.privacyPolicy} hint={m.account.settings.rows.privacyPolicy.description} onPress={() => router.push("/privacy-policy")} />
      </ListGroup>
    </LegalScreen>
  );
}
