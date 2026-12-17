// Motion tokens: the one place durations, curves, springs and gesture
// thresholds live (docs/design/motion-system.md). They control presentation
// only; never use them to time a request, a confirmation from a server or a
// security timeout.

/** Milliseconds. */
export const duration = {
  instant: 0,
  micro: 90,
  fast: 160,
  standard: 220,
  moderate: 320,
  expressive: 480,
  celebration: 800,
} as const;

/** Cubic-bezier control points, for both CSS-style transitions and `Easing.bezier`. */
export const curve = {
  standard: [0.2, 0, 0, 1],
  enter: [0.23, 1, 0.32, 1],
  exit: [0.4, 0, 1, 1],
  linear: [0, 0, 1, 1],
} as const;

/** Reanimated `withSpring` physics. Not interchangeable with other libraries. */
export const spring = {
  press: { mass: 0.6, stiffness: 420, damping: 30 },
  /** The leading edge of the tab indicator. */
  indicator: { mass: 0.8, stiffness: 320, damping: 28 },
  /** The trailing edge: slower, so the indicator stretches and settles. */
  indicatorTrail: { mass: 0.9, stiffness: 190, damping: 26 },
  card: { mass: 1, stiffness: 240, damping: 24 },
  sheet: { mass: 1, stiffness: 300, damping: 32 },
  recover: { mass: 0.8, stiffness: 260, damping: 22 },
} as const;

export const gesture = {
  /** How long a hold-to-confirm control must be held. */
  holdToConfirm: 1200,
  /** Share of a scratch surface that must be cleared before it opens itself. */
  scratchReveal: 0.65,
  /** Movement before a drag is taken as intended. */
  dragSlop: 8,
  /** A sheet dragged this far, or flicked this fast, is dismissed. */
  sheetDismissDistance: 96,
  sheetDismissVelocity: 0.8,
  /** Largest card tilt, in degrees. */
  maxTilt: 5,
  /** Two haptics closer together than this are treated as one. */
  hapticMinInterval: 60,
} as const;
