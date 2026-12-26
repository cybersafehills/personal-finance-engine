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
  /**
   * The link above is 3.3.0 or later: its switch is on the Add screen (iOS 27),
   * and it sends who a message came from. Off until that release is published;
   * change it together with the link, never before.
   */
  shortcutAsksAndSendsSender: process.env.EXPO_PUBLIC_SHORTCUT_3_3 === "true",
  /** Build-time kill switch for on-device storage and sync: set to "true" to ship a build that is online-only, as before. */
  offlineDisabled: process.env.EXPO_PUBLIC_OFFLINE_DISABLED === "true",
  /**
   * The guided first-run questions before sign-up (/get-started). On unless a build sets
   * "false"; with it off, Create account opens sign-up directly. A build-time convenience,
   * never an authorisation control.
   */
  growthOnboarding: process.env.EXPO_PUBLIC_GROWTH_ONBOARDING !== "false",
  /**
   * The drawn first-run journey (features/journey). On unless a build sets "false", which
   * brings back the earlier welcome, sign-up and setup screens. It needs growthOnboarding.
   */
  journeyOnboarding: process.env.EXPO_PUBLIC_JOURNEY_ONBOARDING !== "false",
} as const;

export const isConfigured =
  config.supabaseUrl !== "" &&
  config.supabaseAnonKey !== "" &&
  config.apiBaseUrl !== "";
