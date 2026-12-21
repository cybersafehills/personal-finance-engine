import { useMessages } from "@/i18n/messages";
import { useState } from "react";

import { MenuGroup, MenuRow } from "@/features/settings/MenuUI";
import { useQuery } from "@/hooks/useQuery";

import { disablePush, enablePush, isPushEnabled, pushSupported } from "./push";

/** Device permissions are requested only after the person enables this switch. */
export function PhoneAlerts() {
  const { data, error, refresh } = useQuery(isPushEnabled);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const t = useMessages().insights.push;
  async function toggle(next: boolean) {
    if (busy || data === null) return;
    setBusy(true);
    setMessage(null);
    try {
      if (next) {
        const result = await enablePush();
        if (!result.ok) setMessage(result.message);
      } else await disablePush();
      refresh();
    } catch { setMessage(t.updateFailed); }
    finally { setBusy(false); }
  }
  return <MenuGroup title={t.onThisPhone} footer={message ?? error ?? (pushSupported ? t.supportedFooter : t.unsupportedFooter)}>
    <MenuRow icon="smartphone" label={t.alerts} toggle={!!data} onToggle={toggle} toggleDisabled={!pushSupported || busy || data === null} />
  </MenuGroup>;
}
