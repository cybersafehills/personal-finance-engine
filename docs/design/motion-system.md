# Mobile motion and interaction system

Scope: `oneledger-mobile` only. Web, platform console and marketing are not covered (web already has global reduced-motion CSS and `DestructiveConfirm`).

## Architecture

| Layer | Location | Role |
| --- | --- | --- |
| Tokens | `src/motion/tokens.ts` | `duration` (instant 0, micro 90, fast 160, standard 220, moderate 320, expressive 480, celebration 800 ms), `curve`, `spring`, `gesture` thresholds |
| Preferences | `src/motion/preferences.ts` | `{reduceMotion, haptics, celebrations}`, persisted (`ol.motion-preferences.v1`). `useMotionReduced()` = system setting OR app setting |
| Haptics | `src/motion/haptics.ts` | `haptic(kind)`: selection, light, medium, strong, success, warning, error, confirm, boundary. No-op on web or when disabled; 60 ms dedupe; lazy `require` so builds without `expo-haptics` don't crash |
| Drag | `src/motion/useDrag.ts` | Responder-based drag hook (no gesture-handler) |
| Components | `src/components/motion/*`, `src/components/shell/TabIndicator.tsx` | The ten effects |
| Lab | `src/features/motion-lab/MotionLab.tsx`, routes `(app)/motion-lab*.tsx` | `__DEV__` only, synthetic data |

System accessibility always wins: if the OS asks for reduced motion, the app toggle cannot turn it back on.

## Effects and integration

| Effect | Component | Integrated at | Class |
| --- | --- | --- | --- |
| Liquid tab bar | `TabIndicator` in `MotionTabBar` | Main dock | Required |
| Hold to confirm | `HoldToConfirmButton` | Delete account ("Schedule deletion"), Sync "Discard this entry" | Required |
| Number ticker | `AnimatedAmount` | Home balance (confirmed, visible, ≤16 chars), Goals current amount | Recommended |
| Dynamic sheet | `DynamicSheet` | Save-on status, Plan & billing (compare is expandable) | Recommended |
| Haptic dial | `HapticDial` | Budget allocation percentages | Recommended |
| Particle burst | `ParticleBurst` + `useGoalCelebration` | Goal reached (once per goal) | Optional |
| Success haptic | `haptic("success")` | Pay success sheet, only when `intent.verified` | Recommended |
| Scratch to reveal | `ScratchReveal` | Not integrated | Not applicable: no reward surface; must never hide financial information |
| Tilt-shine card | `TiltShineCard` | Not integrated | Not applicable: plan artwork is in a swipe carousel; balances must not move |
| Elastic card stack | `ElasticCardStack` | Not integrated | Not applicable: a list suits wallets better; PR #323 touches wallets |
| Shared-element zoom | `SharedElementZoom` | Not integrated | Not applicable: `Link.AppleZoom` is alpha, iOS 18+ only, glitches with native headers; falls back to normal navigation elsewhere |

## Implementation matrix (per screen)

Columns: current behaviour → problem → recommended effect → benefit → platforms → complexity → accessibility → performance → security → priority → acceptance criteria.

| Screen | Current | Problem | Effect | Benefit | Platforms | Complexity | Accessibility | Performance | Security | Priority | Acceptance |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Main dock | Per-tab background swap | Selection change is abrupt | Liquid tab indicator (lead/trail springs) | Shows where you went | iOS, Android | Medium | Selected state unchanged; indicator hidden when no tab selected; static under reduced motion | UI-thread transform only | None | Required | Pill follows selection; no indicator off-tabs; reduced motion = instant |
| Delete account | Tap, then dialog | One tap from a destructive flow | Hold to confirm + dialog | Deliberate intent | iOS, Android | Medium | Tap/early release → "Confirm without holding" → same dialog; screen reader opens dialog | Linear fill, timer | Intent only; server still authorises | Required | Single confirm per hold; dialog copy unchanged |
| Sync discard | Tap | Data loss on tap | Hold to confirm | Same | iOS, Android | Low | Same | Same | Same | Required | Same |
| Home balance | Instant swap | Change is easy to miss | Number ticker | Draws attention to a change | iOS, Android | Medium | Label = final value | Per-digit views only while rolling; ≤16 chars | Only confirmed, visible balances; exact strings, no interpolation | Recommended | Rolls on change for the same wallet only; no jump in card height |
| Goals | Instant swap | Same | Number ticker, particle burst on reaching target | Reward moment | iOS, Android | Medium | Label = final value; burst skipped if reduced/off | Burst ≤40 particles; ticker gated by length | Once per goal flag only | Recommended / Optional | Burst fires once per goal, on not-reached → reached |
| Save-on, Plan & billing | RN modals | No drag, no velocity dismiss | Dynamic sheet | Natural dismissal, expandable compare | iOS, Android | Medium | Backdrop tap; handle drag optional | Transform only | Locked option for forced steps | Recommended | Drag past threshold dismisses; backdrop tap dismisses |
| Budget allocation | Text field | Hard to nudge | Haptic dial under each percentage | Tactile steps | iOS, Android | Medium | −/+ buttons, adjustable role | Throttled haptics (60 ms) | Draft values only | Recommended | Steps snap; value stays exact |
| Pay success | Visual only | No tactile confirmation | Success haptic | Reinforces result | iOS, Android | Low | Visual unchanged | Negligible | Only when `intent.verified` | Recommended | No haptic for unverified |
| Scratch, tilt, stack, zoom | n/a | n/a | Built; see integration table | n/a | n/a | n/a | n/a | n/a | n/a | Not applicable | Available in Motion Lab |

## Component catalog

| Component | Key props | Accessibility alternative |
| --- | --- | --- |
| `HoldToConfirmButton` | `label` (verb phrase), `onConfirm`, `confirmation`, `disabled`, `loading`, `holdMs` | "Confirm without holding", screen reader activation opens dialog |
| `ScratchReveal` | grid scratch, `onReveal` (once) | "Reveal without scratching" |
| `TiltShineCard` | passive touch tilt (`tiltFor`) | Static when reduced |
| `ElasticCardStack` | `items`, `selectedId`, `onSelect`, `noun` | Tap-only, expanded list radios |
| `AnimatedAmount` | `value`, `identity`, `enabled`, `variant`, `lead`, `trail` | Label = final value |
| `DynamicSheet` | `visible`, `onClose`, `locked`, `expandable`, `maxHeightRatio` | Backdrop tap |
| `HapticDial` | `value`, `min`, `max`, `step`, `shape`, `format`, `onChange` | −/+ buttons, adjustable role |
| `ParticleBurst` | `burst`, `count`, `spread` | Nothing drawn when reduced/off |
| `SharedElementZoom` (`ZoomSource`/`ZoomTarget`) | `href`, `label` | Normal navigation where unsupported |
| `TabIndicator` | internal to `MotionTabBar` | Hidden when no tab is selected |

## Haptics mapping

| Kind | iOS | Android (`performAndroidHapticsAsync`) |
| --- | --- | --- |
| selection | `selectionAsync` | `Segment_Tick` |
| light | Impact Light | `Context_Click` |
| medium | Impact Medium | `Virtual_Key` |
| strong | Impact Heavy | `Long_Press` |
| boundary | Impact Rigid | `Context_Click` |
| success, confirm | Notification Success | `Confirm` |
| warning, error | Notification Warning / Error | `Reject` |

Web: silent. Haptics preference off: silent. System haptic setting is applied by the OS.

## Accessibility

- Every gesture has a plain alternative: hold-to-confirm has "Confirm without holding" (opens the same dialog) and opens it directly under a screen reader; scratch has "Reveal without scratching"; the dial has −/+ buttons and an adjustable role; the stack is tap-only; sheets have a visible backdrop tap.
- Reduced motion: rolls, bursts, tilt, springs and the liquid indicator become instant or static.
- Animated amounts expose the final value as the accessibility label.

## Security

- Hold-to-confirm is an intention mechanism only. The server must still authorize, validate and be idempotent; it replaces no biometric/PIN/MFA step.
- Animation completion is never used as authorization or success. The ticker draws only already-formatted old and new text; nothing is calculated or interpolated. Pending/unconfirmed amounts do not roll.
- Success haptics fire only for verified payments.
- No telemetry is emitted for motion, and no device-motion data is read or sent.
- Particle/celebration state stores only a per-goal "celebrated" flag.

## Performance

Not measured. Animations use Reanimated shared values on the UI thread; particles are capped at 40; the ticker mounts per-digit views only while rolling. No profiling on a device has been done.

## Verification

- Automated: 218 suites / 2015 tests passed (three consecutive runs), `tsc --noEmit` clean, `expo lint` clean, web export builds.
- One full run during development showed a second failing test that could not be identified or reproduced afterwards; treat the suite as possibly having one flaky test.
- Web preview (react-native-web, 375×812): hold, early release, alternative path, scratch, dial drag, sheet drag/dismiss, ticker (exact value, no card height jump), tab indicator, stack (two peeking layers), burst. No console errors.
- Not verified: any iOS/Android device or simulator, real haptics, VoiceOver/TalkBack, native zoom, tilt by touch, tablets, RTL, performance.

## Limitations

- `expo-haptics` is a new native dependency; a new native build is required.
- The app "Reduce motion" toggle covers the new components plus success sheet, plan carousel, partner offers (card and screen), SteadyMark and FoldFigure. `NavigationChrome`, `PayLauncher` and `PaymentClearButton` use Reanimated's `ReduceMotion.System` and still follow only the phone's setting; the Appearance footer says so.
- On web the "Confirm without holding" dialog does nothing (`Alert.alert` is a no-op); web here is a dev preview.
- Delete-account and sync-discard now require a hold (or the alternative path).
- Open PR #321 touches `MotionTabBar.tsx` and `WalletCarousel.tsx`; expect conflicts.

## Maintenance

- Use tokens, never literal durations; add new haptic kinds in `haptics.ts` only.
- New animated components must call `useMotionReduced()` and provide a non-gesture alternative.
- The theme guardrail forbids hex colours outside `src/theme`.
- Try new effects in the Motion Lab first (Appearance → Motion Lab in dev builds).
