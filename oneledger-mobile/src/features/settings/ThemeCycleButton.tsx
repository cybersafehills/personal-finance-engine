import Feather from '@expo/vector-icons/Feather';
import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import Animated, { cubicBezier } from 'react-native-reanimated';

import { HeaderButton } from '@/components/shell/HeaderButton';
import { useChooseAppStyle } from '@/features/app-experience/AppStyleSwitch';
import { useSessionUserId } from '@/features/auth/SessionProvider';
import { haptic } from '@/motion/haptics';
import { useMotionReduced } from '@/motion/preferences';
import { curve, duration } from '@/motion/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { useMessages } from '@/i18n/messages';

import { HoldRing, RING_DELAY_MS, type RingPhase } from './HoldRing';
import { SwitchNotice, SwitchTip } from './ThemeBubble';
import { THEME_HOLD_MS, useThemeHold } from './theme-hold';
import { rememberThemeTip, useThemeTip } from './theme-tip';

type Icon = ComponentProps<typeof Feather>['name'];
type Notice = { icon: Icon; title: string; detail?: string; failed?: boolean; /** The button wears the new style's icon while this shows. */ onButton?: boolean };

const choices = ['system', 'light', 'dark'] as const;
const icons = { system: 'monitor', light: 'sun', dark: 'moon' } as const;
/** Classic's panelled page, and the same page with nothing on it. */
const styleIcons = { classic: 'layout', express: 'square' } as const;

export const THEME_NOTICE_MS = 1800;
export const STYLE_NOTICE_MS = 3200;
/** Let go after this and it was a hold given up, not a tap: nothing changes. */
export const GIVEN_UP_MS = 500;

/**
 * Tap: cycles Automatic, Light and Dark. Hold for 1.5 seconds: switches between Classic and
 * Minimal (Settings > Button shortcuts can turn that off). A long hold never also cycles
 * the theme: the press ends as a long press, not a tap. Nor does a hold given up halfway.
 *
 * Both answer on the spot: a ring fills during the hold and opens when it lands, the icon
 * turns over, the phone taps back, and a small notice under the button names what is on now.
 */
export function ThemeCycleButton() {
    const { preference, setPreference } = useTheme();
    const msg = useMessages();
    const t = msg.account.settings;
    const s = msg.insights.appStyle;
    const hold = useThemeHold();
    const style = useChooseAppStyle();
    const userId = useSessionUserId();
    const next = choices[(choices.indexOf(preference) + 1) % choices.length];
    const to = style.next;
    const canSwitch = hold.switchStyle && to !== null;
    const names = { classic: s.classic, express: s.minimal };

    const [phase, setPhase] = useState<RingPhase>('idle');
    const [notice, setNotice] = useState<Notice | null>(null);
    const [tipOpen, setTipOpen] = useState(false);
    const holdTick = useRef<ReturnType<typeof setTimeout> | null>(null);
    const pressedAt = useRef<number | null>(null);
    const stopTick = () => { if (holdTick.current) clearTimeout(holdTick.current); holdTick.current = null; };
    useEffect(() => stopTick, []);
    useEffect(() => {
        if (!notice) return;
        const timer = setTimeout(() => setNotice(null), notice.detail ? STYLE_NOTICE_MS : THEME_NOTICE_MS);
        return () => clearTimeout(timer);
    }, [notice]);

    function say(value: Notice) {
        setNotice(value);
        AccessibilityInfo.announceForAccessibility(value.detail ? `${value.title}. ${value.detail}` : value.title);
    }

    async function switchStyle() {
        if (!to) return;
        stopTick();
        pressedAt.current = null;
        setPhase('done');
        haptic('success');
        if (userId) rememberThemeTip(userId);
        // Shown with the switch, not after the save: the app changes at once.
        say({ icon: styleIcons[to], title: s.nowOn(names[to]), detail: s.holdAgain(names[to === 'express' ? 'classic' : 'express']), onButton: true });
        if (await style.choose(to)) return;
        // The app has gone back to the old style, so the notice must not claim otherwise.
        haptic('error');
        say({ icon: styleIcons[to], title: s.switchFailed(names[to]), detail: s.switchFailedHint, failed: true });
    }

    const face: Icon = notice?.onButton ? notice.icon : icons[preference];
    return <View style={styles.anchor}>
        <HoldRing phase={tipOpen && phase === 'idle' ? 'demo' : phase} />
        <HeaderButton
            icon={face}
            face={<TurningIcon name={face} />}
            label={t.themeButton(t.themes[preference], t.themes[next])}
            hint={canSwitch ? s.themeHintHold(names[to]) : t.themeHint}
            onPress={() => {
                const held = pressedAt.current === null ? 0 : Date.now() - pressedAt.current;
                pressedAt.current = null;
                if (held >= GIVEN_UP_MS) return;
                setPreference(next);
                haptic('selection');
                say({ icon: icons[next], title: t.themeOn[next] });
            }}
            onPressIn={canSwitch ? () => {
                pressedAt.current = Date.now();
                setPhase('holding');
                stopTick();
                holdTick.current = setTimeout(() => haptic('light'), RING_DELAY_MS);
            } : undefined}
            onPressOut={() => {
                stopTick();
                setPhase((now) => (now === 'holding' ? 'idle' : now));
            }}
            onLongPress={canSwitch ? () => void switchStyle() : undefined}
            delayLongPress={THEME_HOLD_MS}
        />
        {canSwitch && userId ? <FirstTimeTip key={userId} userId={userId} answered={notice !== null} onOpenChange={setTipOpen} /> : null}
        {notice ? <SwitchNotice key={notice.title} {...notice} /> : null}
    </View>;
}

/** Using the button, either way, answers the tip. */
function FirstTimeTip({ userId, answered, onOpenChange }: { userId: string; answered: boolean; onOpenChange(open: boolean): void }) {
    const s = useMessages().insights.appStyle;
    const { open, close } = useThemeTip(userId);
    useEffect(() => { if (answered && open) close(); });
    useEffect(() => {
        onOpenChange(open);
        if (open) AccessibilityInfo.announceForAccessibility(`${s.tipTitle}. ${s.tipBody}`);
        return () => onOpenChange(false);
    }, [open, onOpenChange, s]);
    if (!open || answered) return null;
    return <SwitchTip title={s.tipTitle} body={s.tipBody} action={s.tipAction} onClose={close} />;
}

const TURN = { from: { opacity: 0, transform: [{ perspective: 200 }, { rotateY: '-90deg' }] }, to: { opacity: 1, transform: [{ perspective: 200 }, { rotateY: '0deg' }] } };
const EASE = cubicBezier(...curve.enter);

/** The icon turns over like a coin when it changes, and is simply there the first time. */
function TurningIcon({ name }: { name: Icon }) {
    const { colors } = useTheme();
    const reduced = useMotionReduced();
    const [first] = useState(name);
    const [turned, setTurned] = useState(false);
    if (!turned && name !== first) setTurned(true);
    return <Animated.View key={name} style={turned && !reduced ? { animationName: TURN, animationDuration: duration.moderate, animationTimingFunction: EASE } : undefined}>
        <Feather name={name} size={20} color={colors.textPrimary} />
    </Animated.View>;
}

const styles = StyleSheet.create({ anchor: { zIndex: 1 } });
