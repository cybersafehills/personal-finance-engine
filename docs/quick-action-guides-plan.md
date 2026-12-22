# Shortcut, widget and control guides (iPhone)

Status: planned, 22 December 2026. Not built.
Working preview: `oneledger-mobile/design-previews/quick-actions-guides.html`.

## Goal

The three rows under Settings › Widgets & quick actions are plain text today. Each becomes a link to its own page, where an animated iPhone shows how to add the shortcut, how to use it and when it helps.

## Pages

Route: `/quick-actions/[guide]`, with `shortcuts`, `screens` and `controls`. `/shortcuts` is already Automatic Tracking. These pages do not need to be added to the external link allow-list.

| Page | Walkthroughs | Shown from |
| --- | --- | --- |
| App shortcuts | Hold the icon; Action Button; Ask Siri | Any supported iOS |
| Home and Lock Screens | Home Screen widget; Lock Screen widget | iOS 17 |
| Controls | Control Center; Lock Screen button | iOS 18 |

The existing `iosSystemActions` build switch still hides the whole group. A page opened on an unsupported version or on Android returns to Settings.

## Decision to confirm: drawn animation or recordings

Recommended: drawn in the app with Reanimated and react-native-svg, both already installed. It supports English and French, both themes and offline use, and adds no native package. Recordings need `expo-video`, an iPhone recording per language, and new recordings when iOS changes. The recorded merchant-code tutor stays a separate, deferred item.

## Build

1. `settings.tsx`: give the rows `onPress`, a link role and a one-line hint. Move the long text into the pages.
2. `src/features/quick-action-guides/`: `PhoneStage` (frame and touch marker), `StepPlayer` (play, pause, back, next, replay) and one step list per walkthrough. Use `MenuScreen`, theme tokens and `useMotionReduced`.
3. `src/app/(app)/quick-actions/[guide].tsx`: version check, page and everyday uses. "Open Shortcuts" uses the existing `SHORTCUTS_APP_URL`.
4. English and French copy in the i18n catalogs. Action names must match `plugins/ios-native-actions.cjs` and `ios-actions-strings.cjs`; add a test for this.

## Rules

- Say that shortcuts open a screen and never send money, and that widgets show no amounts.
- iOS does not let an app add a widget or control for someone, so do not show an "Add for me" button.
- With Reduce Motion on, nothing plays by itself. Playback always has a pause button. Each step is read by VoiceOver; the drawing is hidden from it.
- Stop playback when the page loses focus.
- No new tracking.

## Checks

- Unit tests: rows navigate, version limits, player controls, Reduce Motion, both languages.
- Typecheck, lint, full Jest suite, and web-export screenshots in both themes and with larger text.
- On a real iPhone with the new build, follow all seven walkthroughs. The iOS steps were taken from summaries of Apple's support pages and have not been tried on a phone. The Action Button needs an iPhone that has one.

## First: redesign the shortcuts (built 22 December, needs a test build)

Design: `oneledger-mobile/design-previews/quick-actions-redesign.html`. The guides must show these icons and names.

- Icons are the app's own, in `plugins/icons/outlines.json` (regenerate with `plugins/icons/build.py`). `plugins/ios-icons.cjs` writes them as custom symbols for widgets and controls, and as template images for the icon hold menu.
- The Shortcuts app and Siri use the nearest Apple symbol, because custom symbols are not documented there.
- Names: "Scan to pay", "Record expense", "Wallets". Siri phrases are unchanged.
- Buy airtime replaces Review bills in the large widget and Open wallets in the ten automatic App Shortcuts.
- The small widget has two buttons, Send and USSD by default. Both can be changed by editing the widget, and the same two lead the medium and large sizes.
- "Left to spend" (budget widget) is a later build. It needs an App Group, opt-in, redaction while locked, a last-updated time, and clearing on sign-out and Space change.

### Simulator results, 22 December (iOS 27.2, Xcode 27.3, Release, signed out)

- The app and extension compile, and Xcode accepts all 16 symbols.
- All four controls show their icons in the Control Center gallery. Small icons were drawn too large there; fixed in `ios-icons.cjs`.
- All three widget sizes appear in the gallery; small and large were also added to the Home Screen and checked in light and dark.
- Each half of the small widget opened its own link with the app closed, in about 3 seconds, the same as a plain link.
- The icon hold menu shows its four icons.
- Not covered: signed-in screens, a locked phone, controls added to Control Center or the Lock Screen, tinted and clear modes, French, and updating a widget from the old version.

### Check on a real iPhone

- Xcode accepts the custom symbols, and all four controls show their icon in Control Center and on the Lock Screen.
- Each half of the small widget opens its own screen: app closed, app in the background, and app locked.
- The icon hold menu shows its four icons at the right size.
- Widgets in light, dark, tinted and clear Home Screens, and in French.
- A widget already on the Home Screen survives the update.
