import { HeaderButton } from '@/components/shell/HeaderButton';
import { useTheme } from '@/theme/ThemeProvider';
import { useMessages } from '@/i18n/messages';
const choices = ['system', 'light', 'dark'] as const;
const icons = { system: 'monitor', light: 'sun', dark: 'moon' } as const;
export function ThemeCycleButton() {
    const { preference, setPreference } = useTheme();
    const t = useMessages().account.settings;
    const labels = t.themes;
    const next = choices[(choices.indexOf(preference) + 1) % choices.length];
    return <HeaderButton icon={icons[preference]} label={t.themeButton(labels[preference], labels[next])} hint={t.themeHint} onPress={() => setPreference(next)} />;
}
