import { router } from "expo-router";
import { View } from "react-native";

import { Text } from "@/components/ds";
import { usePrivacy } from "@/features/privacy/PrivacyProvider";
import { MenuGroup, MenuRow, MenuScreen } from "@/features/settings/MenuUI";
import { useMessages } from "@/i18n/messages";

// What is visible on this phone's screen. These are the app's own settings
// (the same one as the eye on Home); they are stored on the phone, per
// signed-in person, and change nobody's access.
export default function Privacy() {
  const { amountsHidden, fullPrivacy, toggleAmountsHidden, setFullPrivacy, saveError } = usePrivacy();
  const t = useMessages().account.privacy;
  return (
    <MenuScreen title={t.title} anchor="Balances & data" subtitle={t.subtitle}>
      <MenuGroup title={t.onThisPhone} footer={t.hideFooter}>
        <MenuRow icon="eye-off" label={t.hide} toggle={amountsHidden} onToggle={(next) => { if (next !== amountsHidden) toggleAmountsHidden(); }} toggleDisabled={fullPrivacy} />
      </MenuGroup>
      <MenuGroup footer={t.fullFooter}>
        <MenuRow icon="shield" label={t.full} toggle={fullPrivacy} onToggle={setFullPrivacy} />
      </MenuGroup>
      {saveError ? <Text variant="label" color="attention" accessibilityRole="alert">{saveError}</Text> : null}
      <View>
        <MenuGroup title={t.yourData}>
          <MenuRow role="link" icon="download" label={t.exportOrDelete} onPress={() => router.push("/delete-account")} />
        </MenuGroup>
      </View>
      <Text variant="caption" color="textMuted">{t.websiteUnchanged}</Text>
    </MenuScreen>
  );
}
