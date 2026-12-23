import { useMessages } from "@/i18n/messages";
import { useState } from "react";

import { MenuGroup, MenuRow } from "@/features/settings/MenuUI";
import { useQuery } from "@/hooks/useQuery";

import { enablePush, isPushEnabled, pushSupported, turnOffPush } from "./push";

/** Device permissions are requested only after the person enables this switch. */
export function PhoneAlerts() {
  const { data, error, refresh } = useQuery(isPushEnabled);
  const [busy, setBusy] = useState(false);
  // What the person just chose. Registering takes a few seconds, so the switch moves at once
  // and goes back only if it did not work.
  const [chosen, setChosen] = useState<boolean | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const t = useMessages().insights.push;
  // Confirmed: from here the phone's own answer leads again (alerts can be blocked in Settings).
  if (chosen !== null && !busy && data === chosen) setChosen(null);
  async function toggle(next: boolean) {
    if (busy || data === null) return;
    setBusy(true);
    setChosen(next);
    setMessage(null);
    try {
      if (next) {
        const result = await enablePush();
        if (!result.ok) { setMessage(result.message); setChosen(null); }
      } else await turnOffPush();
      refresh();
    } catch { setMessage(t.updateFailed); setChosen(null); }
    finally { setBusy(false); }
  }
  return <MenuGroup title={t.onThisPhone} footer={message ?? error ?? (pushSupported ? t.supportedFooter : t.unsupportedFooter)}>
    <MenuRow icon="smartphone" label={t.alerts} toggle={chosen ?? !!data} onToggle={toggle} toggleDisabled={!pushSupported || data === null} />
  </MenuGroup>;
}
