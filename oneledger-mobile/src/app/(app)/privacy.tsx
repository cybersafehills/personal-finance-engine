import { router } from "expo-router";
import { View } from "react-native";

import { Text } from "@/components/ds";
import { usePrivacy } from "@/features/privacy/PrivacyProvider";
import { MenuGroup, MenuRow, MenuScreen } from "@/features/settings/MenuUI";

// What is visible on this phone's screen. These are the app's own settings
// (the same one as the eye on Home); they are stored on the phone, per
// signed-in person, and change nobody's access.
export default function Privacy() {
  const { amountsHidden, fullPrivacy, toggleAmountsHidden, setFullPrivacy, saveError } = usePrivacy();
  return (
    <MenuScreen title="Privacy" subtitle="What shows on this phone's screen. Sign-in protection is under App lock.">
      <MenuGroup title="On this phone" footer="The same switch as the eye on Home. OneLedger remembers it on this phone.">
        <MenuRow icon="eye-off" label="Hide balances" toggle={amountsHidden} onToggle={(next) => { if (next !== amountsHidden) toggleAmountsHidden(); }} toggleDisabled={fullPrivacy} />
      </MenuGroup>
      <MenuGroup footer="Also hides amounts in most lists and from screen readers. Payment, request, report, Insights and sync screens, and the all-time totals on Transactions, may still show them. Exports are not affected.">
        <MenuRow icon="shield" label="Full privacy mode" toggle={fullPrivacy} onToggle={setFullPrivacy} />
      </MenuGroup>
      {saveError ? <Text variant="label" color="attention" accessibilityRole="alert">{saveError}</Text> : null}
      <View>
        <MenuGroup title="Your data">
          <MenuRow role="link" icon="download" label="Export or delete your data" onPress={() => router.push("/delete-account")} />
        </MenuGroup>
      </View>
      <Text variant="caption" color="textMuted">These settings don&apos;t change the website&apos;s privacy settings.</Text>
    </MenuScreen>
  );
}
