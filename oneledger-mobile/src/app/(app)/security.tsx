import { useState } from "react";
import { Platform, View } from "react-native";
import { Card, Text } from "@/components/ds";
import { MenuGroup, MenuRow, MenuScreen } from "@/features/settings/MenuUI";
import { useLock } from "@/features/lock/LockProvider";
import { space } from "@/theme/tokens";
import { useMessages } from "@/i18n/messages";

export default function Security() {
  const { available, enabled, setEnabled } = useLock();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const t = useMessages().account.appLock;
  async function toggle(next: boolean) {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const changed = await setEnabled(next);
      if (!changed) setMessage(t.notConfirmed);
    } catch { setMessage(t.updateFailed); }
    finally { setBusy(false); }
  }
  return (
    <MenuScreen title={t.title} anchor="App lock">
      <Card style={{ gap: space[2] }}>
        <Text variant="title">{t.cardTitle}</Text>
        <Text color="textMuted">{t.cardBody}</Text>
      </Card>
      <MenuGroup title={t.group} footer={t.footer}>
        <MenuRow icon="lock" label={t.title} toggle={enabled} onToggle={toggle} toggleDisabled={!available || busy} />
      </MenuGroup>
      <View style={{ gap: space[3] }}>
        {!available && enabled ? <Text variant="label" color="attention">{t.stillOn}</Text> : !available ? <Text variant="label" color="attention">{t.needs}{Platform.OS === "web" ? t.notOnWeb : t.setUp}</Text> : null}
        {message ? <Text variant="label" color="attention" accessibilityRole="alert">{message}</Text> : null}
        <Text variant="label" color="textMuted">{t.recordingContinues}</Text>
      </View>
    </MenuScreen>
  );
}
