import { router } from "expo-router";
import { useMemo } from "react";

import { MenuGroup, MenuRow, MenuScreen } from "@/features/settings/MenuUI";
import { getPayConfigForDisplay } from "@/features/pay/config-cache";
import { HOLD_ACTIONS, HOLD_DURATIONS, holdActionAvailable } from "@/features/pay/hold-action";
import { setHoldPrefs, useHoldPrefs } from "@/features/pay/hold-store";
import { useChooseAppStyle } from "@/features/app-experience/AppStyleSwitch";
import { setThemeHold, useThemeHold } from "@/features/settings/theme-hold";
import { useMessages } from "@/i18n/messages";
import { useTheme } from "@/theme/ThemeProvider";

// Button shortcuts: what holding the centre Pay button does (and for how long), and what
// holding the theme button at the top does. Taps never change: Pay opens the Pay menu, the
// theme button cycles Automatic, Light and Dark. Kept on this phone. (The route is still
// /pay-button so older links keep working.)
export default function ButtonShortcuts() {
  const all = useMessages();
  const m = all.pay;
  const t = m.shortcuts;
  const prefs = useHoldPrefs();
  const themeHold = useThemeHold();
  const style = useChooseAppStyle();
  const { preference } = useTheme();
  const themeLabel = all.account.settings.themes[preference];
  const config = useMemo(() => getPayConfigForDisplay(), []);

  return (
    <MenuScreen title={t.title} subtitle={t.subtitle}>
      <MenuGroup title={t.themeGroup} footer={t.themeFooter(themeLabel)}>
        <MenuRow label={t.theme} icon="sun" value={themeLabel} role="link" onPress={() => router.push("/appearance")} />
        {style.available ? <MenuRow label={t.holdSwitch} icon="repeat" toggle={themeHold.switchStyle} onToggle={(v) => void setThemeHold({ switchStyle: v })} /> : null}
      </MenuGroup>
      <MenuGroup title={t.payGroup} footer={t.payFooter}>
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
