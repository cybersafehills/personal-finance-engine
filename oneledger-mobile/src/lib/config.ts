// Runtime configuration. EXPO_PUBLIC_* values are inlined at build time and
// are public by design (the Supabase anon key is not a secret; Row Level
// Security is the boundary). Never put a service-role key or any other
// secret in an EXPO_PUBLIC_ variable.

export const config = {
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL ?? "",
  supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? "",
  /** Origin of the OneLedger web app that serves /api/mobile/*. */
  apiBaseUrl: (process.env.EXPO_PUBLIC_API_BASE_URL ?? "").replace(/\/+$/, ""),
  /** Apple-published release of "OneLedger Capture": one install for pairing and recording. */
  combinedShortcutUrl: process.env.EXPO_PUBLIC_COMBINED_SHORTCUT_URL ?? "https://www.icloud.com/shortcuts/334ab9adfc084982a294bc37a1d161aa",
  /**
   * The published shortcut (3.2.2) arrives with its Messages automation inside,
   * so the last setup step is a single switch (on iOS 27 and later; older
   * iPhones get the hand-made steps). Set to "false" to show the hand-made
   * steps to everyone, for example when pointing at an older shortcut link.
   */
  shortcutHasAutomation: process.env.EXPO_PUBLIC_SHORTCUT_HAS_AUTOMATION !== "false",
  /** Build-time kill switch for on-device storage and sync: set to "true" to ship a build that is online-only, as before. */
  offlineDisabled: process.env.EXPO_PUBLIC_OFFLINE_DISABLED === "true",
  /**
   * The 7-day free trial screens and the Home trial card. Off unless a build
   * sets "true". Leave it off until in-app billing is connected in
   * features/plan/billing.ts.
   */
  trialPaywall: process.env.EXPO_PUBLIC_TRIAL_PAYWALL === "true",
  /**
   * The guided first-run questions before sign-up (/get-started). Off unless a build sets
   * "true"; with it off, Create account opens sign-up directly. A build-time convenience,
   * never an authorisation control.
   */
  growthOnboarding: process.env.EXPO_PUBLIC_GROWTH_ONBOARDING === "true",
  /**
   * The drawn first-run journey (features/journey). Off unless a build sets "true". It opens
   * the preview at /journey-preview, with links from sign-in and Settings. Together with
   * growthOnboarding it also replaces the welcome pages and the questions (steps 1 to 7).
   */
  journeyOnboarding: process.env.EXPO_PUBLIC_JOURNEY_ONBOARDING === "true",
} as const;

export const isConfigured =
  config.supabaseUrl !== "" &&
  config.supabaseAnonKey !== "" &&
  config.apiBaseUrl !== "";
