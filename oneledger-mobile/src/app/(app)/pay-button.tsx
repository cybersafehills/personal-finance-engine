import { useMemo } from "react";

import { MenuGroup, MenuRow, MenuScreen } from "@/features/settings/MenuUI";
import { getPayConfigCache } from "@/features/pay/config-cache";
import { HOLD_ACTIONS, HOLD_DURATIONS, holdActionAvailable } from "@/features/pay/hold-action";
import { setHoldPrefs, useHoldPrefs } from "@/features/pay/hold-store";
import { useMessages } from "@/i18n/messages";

// What holding the centre Pay button does, and for how long. A tap always opens
// the Pay menu. Only actions this account can use can be picked; the choice is
// kept on this phone.
export default function PayButtonSettings() {
  const m = useMessages().pay;
  const prefs = useHoldPrefs();
  const config = useMemo(() => getPayConfigCache(), []);

  return (
    <MenuScreen title={m.hold.title} subtitle={m.hold.subtitle}>
      <MenuGroup title={m.hold.group} footer={m.hold.groupFooter}>
        {HOLD_ACTIONS.filter((a) => holdActionAvailable(a.id, config)).map((a) => (
          <MenuRow
            key={a.id}
            role="radio"
            label={a.label}
            icon={a.id === "scan" ? "maximize" : a.id === "ussd" ? "hash" : a.id === "my_banks" ? "credit-card" : "send"}
            selected={prefs.action === a.id}
            a11yLabel={prefs.action === a.id ? m.hold.selected(a.label) : a.label}
            onPress={() => void setHoldPrefs({ action: a.id })}
          />
        ))}
      </MenuGroup>
      {prefs.action !== "sheet" ? (
        <MenuGroup title={m.hold.durationGroup} footer={m.hold.durationFooter}>
          {HOLD_DURATIONS.map((d) => (
            <MenuRow
              key={d.ms}
              label={d.label}
              role="radio"
              selected={prefs.durationMs === d.ms}
              a11yLabel={prefs.durationMs === d.ms ? m.hold.selected(d.label) : d.label}
              onPress={() => void setHoldPrefs({ durationMs: d.ms })}
            />
          ))}
        </MenuGroup>
      ) : null}
    </MenuScreen>
  );
}
