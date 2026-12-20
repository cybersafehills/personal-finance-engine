import { AccessibilityInfo } from 'react-native';

import { HeaderButton } from '@/components/shell/HeaderButton';
import { useChooseAppStyle } from '@/features/app-experience/AppStyleSwitch';
import { haptic } from '@/motion/haptics';
import { useTheme } from '@/theme/ThemeProvider';

import { THEME_HOLD_MS, useThemeHold } from './theme-hold';

const choices = ['system', 'light', 'dark'] as const;
const labels = { system: 'Automatic', light: 'Light', dark: 'Dark' };
const icons = { system: 'monitor', light: 'sun', dark: 'moon' } as const;

/**
 * Tap: cycles Automatic, Light and Dark. Hold for 1.5 seconds: switches between Classic and
 * Minimal (Settings > Button shortcuts can turn that off). A long hold never also cycles
 * the theme: the press ends as a long press, not a tap.
 */
export function ThemeCycleButton() {
    const { preference, setPreference } = useTheme();
    const hold = useThemeHold();
    const style = useChooseAppStyle();
    const next = choices[(choices.indexOf(preference) + 1) % choices.length];
    const canSwitch = hold.switchStyle && style.available;
    const target = style.selected === 'express' ? 'Classic' : 'Minimal';
    return <HeaderButton
        icon={icons[preference]}
        label={`Theme: ${labels[preference]}. Switch to ${labels[next]}`}
        hint={canSwitch ? `Cycles Automatic, Light and Dark. Hold to switch to ${target}.` : 'Cycles Automatic, Light and Dark. Saves on this device.'}
        onPress={() => setPreference(next)}
        onLongPress={canSwitch ? () => {
            haptic('medium');
            AccessibilityInfo.announceForAccessibility(`Switched to ${target}`);
            void style.toggle();
        } : undefined}
        delayLongPress={THEME_HOLD_MS}
    />;
}
