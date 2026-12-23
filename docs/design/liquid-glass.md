# Liquid Glass on iPhone

Scope: `oneledger-mobile`. Design board: `oneledger-mobile/design-previews/liquid-glass-blueprint.html` (open it in a browser). The board is a web approximation for agreeing on look and motion; it is not proof of how iOS draws glass.

## Rule

Glass is only for controls and navigation that float over moving content. Cards, transaction lists, amounts, forms, confirmations and sheet content stay solid. Before making something glass, name what is visible behind it. If the answer is "the plain page", keep it solid.

## Where it lives

| Piece | Location |
| --- | --- |
| Shared surface, tint, availability check | `src/components/ds/GlassSurface.tsx` (`GlassSurface`, `useGlass`, `GLASS_TINT`) |
| Reduce Transparency, live | `src/components/ds/useReduceTransparency.ts` |
| The Classic dock | `src/components/shell/MotionTabBar.tsx` |
| The Minimal bar, with its own tint and edge | `src/components/shell/MinimalDock.tsx` (`MINIMAL_GLASS_TINT`) |
| Native module | `expo-glass-effect`. It already shipped with the app through `expo-router`; it is now a direct dependency too |

The surface sits behind the labels as a sibling, never around them. It takes no touches, so labels, targets, accessibility and motion belong to the control in front.

## Which surface you get

| Phone | Surface |
| --- | --- |
| iOS 26 or later with the glass API | Glass |
| Same, with Reduce Transparency on (also when switched while the app is open) | Solid |
| Until the phone has answered the Reduce Transparency question | Solid |
| Older iOS, Android, or a build without the module | Solid, as before |

The minimum iOS version did not change.

## Tint

`GLASS_TINT` is how much of the theme's `surface` colour is laid into the glass: **0.30 in light, 0.70 in dark**.

Measured on the iPhone 17e simulator (iOS 27.2) with bands of black, white, hero green, Pay orange and pink behind the dock. Each cell is the worst contrast of a normal label / the selected label. The target is 4.5.

| Tint | Light (worst: black behind) | Dark (worst: white behind) |
| --- | --- | --- |
| 0 | 4.87 / 2.77 | 1.82 / 1.53 |
| 0.2 | 6.94 / 3.95 | 2.65 / 2.22 |
| 0.3 | **8.26 / 4.70** | 3.23 / 2.70 |
| 0.4 | 9.74 / 5.54 | 3.96 / 3.32 |
| 0.5 | 11.14 / 6.35 | 5.06 / 4.24 |
| 0.55 | not measured | 5.63 / 4.72 |

In dark, 0.55 already passes on contrast, but the names and amounts of a row behind could still be read between the labels. At 0.70 that clutter is mostly gone and the glass still shows. The contrast at 0.70 was not measured separately; more tint only moves the background further from the labels, so it is higher than at 0.55.

At 0.6 in light the glass can no longer be seen. Apple can change the material in any iOS release, so measure again after a major update and before using the surface under different label colours.

## Minimal

`MINIMAL_GLASS_TINT` is **0.60 in light and in dark**. Minimal's unselected labels are grey, so light needs twice Classic's tint. In dark the bar already sits on a fade to the page colour, which does part of the work. Same bands and phone as above; each cell is the worst contrast of an unselected label.

| Tint | Light | Dark |
| --- | --- | --- |
| 0.3 | 2.98 | 3.90 |
| 0.4 | 3.47 | not measured |
| 0.5 | 4.02 | 4.76 |
| 0.6 | **4.66** | **5.13** |
| 0.7 | 5.31 | 5.57 |

- **Tint with `surface`, not the bar's old grey.** The grey (`navSelectedBg`) kept more of the glass look, but in light it reached only 3.22 at 0.8.
- **Light has a 1 pt ring, drawn as a shadow.** White glass on a white page has no edge, and iOS hides a normal border on glass. Dark glass draws its own rim.
- Over a plain white list the light bar therefore looks white. The glass shows when colour or dark content passes behind it. The owner chose this over keeping the grey pill in light (2026-12-23).

## Limits

- Do not rest the surface or a parent at an opacity below 1: iOS can stop drawing the glass. Fading a parent out and back in is fine; it was checked with detail screens, the keyboard, Pay, and switching between Classic and Minimal with the dock on screen.
- Do not stack glass on glass.
- New springs go in `src/motion/tokens.ts`. The glass itself has no animation.
- Tests run without glass (`src/test/setup.ts`); `glass-surface.test.tsx` switches it on.
