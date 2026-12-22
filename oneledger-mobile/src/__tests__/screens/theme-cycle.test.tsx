import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';
import { resetPromptsForTests } from '@/features/prompts/prompt-queue';
import { GIVEN_UP_MS, STYLE_NOTICE_MS, ThemeCycleButton, THEME_NOTICE_MS } from '@/features/settings/ThemeCycleButton';
import { themeTipKey } from '@/features/settings/theme-tip';
import { ThemeProvider } from '@/theme/ThemeProvider';
import type { AppExperience } from '../../../../web/shared/app-experience';
const mockSave = jest.fn();
const mockHaptic = jest.fn();
jest.mock('@/motion/haptics', () => ({ haptic: (kind: string) => mockHaptic(kind) }));
const mockStyle: { next: AppExperience | null; choose: jest.Mock } = { next: null, choose: jest.fn() };
jest.mock('@/features/app-experience/AppStyleSwitch', () => ({ useChooseAppStyle: () => mockStyle }));
let mockPath = '/more';
jest.mock('expo-router', () => ({ usePathname: () => mockPath }));
let mockUser: string | null = 'u1';
jest.mock('@/features/auth/SessionProvider', () => ({ useSessionUserId: () => mockUser }));
let mockGuides: { active: boolean } | null = null;
jest.mock('@/features/guides/context', () => ({ useGuides: () => mockGuides }));
const mockStore = new Map<string, string>();
jest.mock('@/lib/device-store', () => ({ deviceStore: {
    get: async (k: string) => mockStore.get(k) ?? null,
    set: async (k: string, v: string) => { mockStore.set(k, v); },
    remove: async (k: string) => { mockStore.delete(k); },
} }));
jest.mock('@/theme/preference', () => ({ ...jest.requireActual('@/theme/preference'), savePreference: (value: string) => mockSave(value) }));
it('cycles Automatic, Light, Dark and back, persisting every choice', async () => {
    await render(<ThemeProvider initialPreference="system"><ThemeCycleButton /></ThemeProvider>);
    await fireEvent.press(screen.getByRole('button', { name: 'Theme: Automatic. Switch to Light' }));
    expect(mockSave).toHaveBeenLastCalledWith('light');
    await fireEvent.press(screen.getByRole('button', { name: 'Theme: Light. Switch to Dark' }));
    expect(mockSave).toHaveBeenLastCalledWith('dark');
    await fireEvent.press(screen.getByRole('button', { name: 'Theme: Dark. Switch to Automatic' }));
    expect(mockSave).toHaveBeenLastCalledWith('system');
});


const button = () => screen.getByRole('button', { name: /^Theme:/ });
const tree = () => <ThemeProvider initialPreference="light"><ThemeCycleButton /></ThemeProvider>;
const wait = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });

describe('what the button answers', () => {
    let announce: jest.SpyInstance;
    beforeEach(() => {
        jest.useFakeTimers();
        resetPromptsForTests();
        mockStore.clear();
        mockHaptic.mockClear();
        mockStore.set(themeTipKey('u1'), 'seen');
        Object.assign(mockStyle, { next: 'express', choose: jest.fn(async () => true) });
        mockPath = '/more'; mockUser = 'u1'; mockGuides = null;
        announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
    });
    // Unmount on the same clock the screen was drawn with, or the next render never settles.
    afterEach(async () => { await cleanup(); jest.clearAllTimers(); announce.mockRestore(); jest.useRealTimers(); });

    it('names the theme a tap turned on, then clears it', async () => {
        await render(tree());
        await fireEvent.press(button());
        expect(screen.getByText('Dark theme is on')).toBeTruthy();
        expect(announce).toHaveBeenLastCalledWith('Dark theme is on');
        await fireEvent.press(button());
        expect(screen.queryByText('Dark theme is on')).toBeNull();
        expect(screen.getByText('Theme follows your phone')).toBeTruthy();
        await wait(THEME_NOTICE_MS + 50);
        expect(screen.queryByTestId('switch-notice')).toBeNull();
        expect(mockStyle.choose).not.toHaveBeenCalled();
    });

    it('fills the ring during a hold and unwinds it when let go early', async () => {
        await render(tree());
        await fireEvent(button(), 'pressIn');
        expect(screen.getByTestId('hold-ring-holding', { includeHiddenElements: true })).toBeTruthy();
        await fireEvent(button(), 'pressOut');
        expect(screen.getByTestId('hold-ring-idle', { includeHiddenElements: true })).toBeTruthy();
        await wait(2000);
        // Let go before the ring started: not even the first tick.
        expect(mockHaptic).not.toHaveBeenCalled();
        expect(mockStyle.choose).not.toHaveBeenCalled();
    });

    it('changes nothing when a hold is given up halfway, and still takes the next tap', async () => {
        await render(tree());
        mockSave.mockClear();
        await fireEvent(button(), 'pressIn');
        await wait(GIVEN_UP_MS + 100);
        await fireEvent(button(), 'pressOut');
        await fireEvent.press(button());
        expect(mockSave).not.toHaveBeenCalled();
        expect(mockStyle.choose).not.toHaveBeenCalled();
        expect(screen.queryByTestId('switch-notice')).toBeNull();
        await fireEvent(button(), 'pressIn');
        await wait(120);
        await fireEvent(button(), 'pressOut');
        await fireEvent.press(button());
        expect(mockSave).toHaveBeenLastCalledWith('dark');
    });

    it('lands a hold: switches, taps back and says which style is on', async () => {
        await render(tree());
        await fireEvent(button(), 'pressIn');
        await fireEvent(button(), 'longPress');
        await fireEvent(button(), 'pressOut');
        expect(mockStyle.choose).toHaveBeenCalledWith('express');
        expect(mockSave).not.toHaveBeenCalledWith('minimal');
        expect(screen.getByTestId('hold-ring-done', { includeHiddenElements: true })).toBeTruthy();
        expect(mockHaptic).toHaveBeenCalledWith('success');
        expect(screen.getByText('Minimal is on')).toBeTruthy();
        expect(screen.getByText('Hold again for Classic')).toBeTruthy();
        expect(announce).toHaveBeenLastCalledWith('Minimal is on. Hold again for Classic');
        await wait(STYLE_NOTICE_MS + 50);
        expect(screen.queryByTestId('switch-notice')).toBeNull();
    });

    it('takes the claim back when the choice could not be saved', async () => {
        mockStyle.choose.mockResolvedValue(false);
        await render(tree());
        await fireEvent(button(), 'longPress');
        await wait(0);
        expect(screen.queryByText('Minimal is on')).toBeNull();
        expect(screen.getByText("Couldn't switch to Minimal")).toBeTruthy();
        expect(mockHaptic).toHaveBeenLastCalledWith('error');
    });

    it('offers no hold when there is nothing to switch to', async () => {
        mockStyle.next = null;
        await render(tree());
        await fireEvent(button(), 'pressIn');
        expect(screen.queryByTestId('hold-ring-holding', { includeHiddenElements: true })).toBeNull();
        expect(button().props.accessibilityHint).not.toMatch(/Hold/);
    });

    describe('the first-time tip', () => {
        const tip = () => screen.queryByTestId('switch-tip');
        beforeEach(() => mockStore.clear());

        it('shows once on More, and stays gone after Got it', async () => {
            const first = await render(tree());
            await wait(2000);
            expect(tip()).toBeTruthy();
            expect(screen.getByTestId('hold-ring-demo', { includeHiddenElements: true })).toBeTruthy();
            await fireEvent.press(screen.getByRole('button', { name: 'Got it' }));
            expect(tip()).toBeNull();
            await first.unmount();
            await render(tree());
            await wait(5000);
            expect(tip()).toBeNull();
        });

        it('is answered by using the button', async () => {
            await render(tree());
            await wait(2000);
            await fireEvent(button(), 'longPress');
            expect(tip()).toBeNull();
            await wait(STYLE_NOTICE_MS + 2000);
            expect(tip()).toBeNull();
        });

        it('waits for More and never covers a running guide', async () => {
            mockPath = '/';
            const view = await render(tree());
            await wait(3000);
            expect(tip()).toBeNull();
            mockPath = '/more'; mockGuides = { active: true };
            await view.rerender(tree());
            await wait(3000);
            expect(tip()).toBeNull();
            mockGuides = { active: false };
            await view.rerender(tree());
            await wait(3000);
            expect(tip()).toBeTruthy();
        });

        it('stays away when the hold is not available', async () => {
            mockStyle.next = null;
            await render(tree());
            await wait(3000);
            expect(tip()).toBeNull();
            expect(mockStore.size).toBe(0);
        });

        it('belongs to the person, not the phone', async () => {
            mockStore.set(themeTipKey('someone-else'), 'seen');
            await render(tree());
            await wait(2000);
            expect(tip()).toBeTruthy();
        });
    });
});
