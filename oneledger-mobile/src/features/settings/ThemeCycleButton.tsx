import { HeaderButton } from '@/components/shell/HeaderButton';
import { useTheme } from '@/theme/ThemeProvider';
const choices = ['system', 'light', 'dark'] as const;
const labels = { system: 'Automatic', light: 'Light', dark: 'Dark' };
const icons = { system: 'monitor', light: 'sun', dark: 'moon' } as const;
export function ThemeCycleButton() {
    const { preference, setPreference } = useTheme();
    const next = choices[(choices.indexOf(preference) + 1) % choices.length];
    return <HeaderButton icon={icons[preference]} label={`Theme: ${labels[preference]}. Switch to ${labels[next]}`} hint="Cycles Automatic, Light and Dark. Saves on this device." onPress={() => setPreference(next)} />;
}
