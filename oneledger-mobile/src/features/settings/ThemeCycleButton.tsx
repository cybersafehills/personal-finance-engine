import { AccessibilityInfo } from 'react-native';

import { HeaderButton } from '@/components/shell/HeaderButton';
import { useChooseAppStyle } from '@/features/app-experience/AppStyleSwitch';
import { haptic } from '@/motion/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import { useMessages } from '@/i18n/messages';

import { THEME_HOLD_MS, useThemeHold } from './theme-hold';

const choices = ['system', 'light', 'dark'] as const;
const icons = { system: 'monitor', light: 'sun', dark: 'moon' } as const;

/**
 * Tap: cycles Automatic, Light and Dark. Hold for 1.5 seconds: switches between Classic and
 * Minimal (Settings > Button shortcuts can turn that off). A long hold never also cycles
 * the theme: the press ends as a long press, not a tap.
 */
export function ThemeCycleButton() {
    const { preference, setPreference } = useTheme();
    const msg = useMessages();
    const t = msg.account.settings;
    const s = msg.insights.appStyle;
    const labels = t.themes;
    const hold = useThemeHold();
    const style = useChooseAppStyle();
    const next = choices[(choices.indexOf(preference) + 1) % choices.length];
    const canSwitch = hold.switchStyle && style.available;
    const target = style.selected === 'express' ? s.classic : s.minimal;
    return <HeaderButton
        icon={icons[preference]}
        label={t.themeButton(labels[preference], labels[next])}
        hint={canSwitch ? s.themeHintHold(target) : t.themeHint}
        onPress={() => setPreference(next)}
        onLongPress={canSwitch ? () => {
            haptic('medium');
            AccessibilityInfo.announceForAccessibility(s.switchedTo(target));
            void style.toggle();
        } : undefined}
        delayLongPress={THEME_HOLD_MS}
    />;
}
