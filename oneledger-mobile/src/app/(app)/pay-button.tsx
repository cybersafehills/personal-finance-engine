import { router } from "expo-router";
import { useMemo } from "react";

import { MenuGroup, MenuRow, MenuScreen } from "@/features/settings/MenuUI";
import { getPayConfigCache } from "@/features/pay/config-cache";
import { HOLD_ACTIONS, HOLD_DURATIONS, holdActionAvailable } from "@/features/pay/hold-action";
import { setHoldPrefs, useHoldPrefs } from "@/features/pay/hold-store";
import { useChooseAppStyle } from "@/features/app-experience/AppStyleSwitch";
import { setThemeHold, useThemeHold } from "@/features/settings/theme-hold";
import { useTheme } from "@/theme/ThemeProvider";

const THEME_LABELS = { system: "Automatic", light: "Light", dark: "Dark" } as const;

// Button shortcuts: what holding the centre Pay button does (and for how long), and what
// holding the theme button at the top does. Taps never change: Pay opens the Pay menu, the
// theme button cycles Automatic, Light and Dark. Kept on this phone. (The route is still
// /pay-button so older links keep working.)
export default function ButtonShortcuts() {
  const prefs = useHoldPrefs();
  const themeHold = useThemeHold();
  const style = useChooseAppStyle();
  const { preference } = useTheme();
  const config = useMemo(() => getPayConfigCache(), []);

  return (
    <MenuScreen title="Button shortcuts" subtitle="Tap does the usual thing. Hold for a shortcut.">
      <MenuGroup title="Theme button" footer={`Tap changes the theme (now ${THEME_LABELS[preference]}). Hold it for 1.5 seconds to switch between Classic and Minimal.`}>
        <MenuRow label="Theme" icon="sun" value={THEME_LABELS[preference]} role="link" onPress={() => router.push("/appearance")} />
        {style.available ? <MenuRow label="Hold to switch Classic / Minimal" icon="repeat" toggle={themeHold.switchStyle} onToggle={(v) => void setThemeHold({ switchStyle: v })} /> : null}
      </MenuGroup>
      <MenuGroup title="Pay button: when I hold it" footer="Tap opens Pay & Services. Actions your account can't use yet are not offered.">
        {HOLD_ACTIONS.filter((a) => holdActionAvailable(a.id, config)).map((a) => (
          <MenuRow
            key={a.id}
            role="radio"
            label={a.label}
            icon={a.id === "scan" ? "maximize" : a.id === "ussd" ? "hash" : a.id === "my_banks" ? "credit-card" : "send"}
            selected={prefs.action === a.id}
            a11yLabel={`${a.label}${prefs.action === a.id ? ", selected" : ""}`}
            onPress={() => void setHoldPrefs({ action: a.id })}
          />
        ))}
      </MenuGroup>
      {prefs.action !== "sheet" ? (
        <MenuGroup title="How long to hold" footer="Shorter is quicker, but easier to trigger by accident.">
          {HOLD_DURATIONS.map((d) => (
            <MenuRow
              key={d.ms}
              label={d.label}
              role="radio"
              selected={prefs.durationMs === d.ms}
              a11yLabel={`${d.label}${prefs.durationMs === d.ms ? ", selected" : ""}`}
              onPress={() => void setHoldPrefs({ durationMs: d.ms })}
            />
          ))}
        </MenuGroup>
      ) : null}
    </MenuScreen>
  );
}
