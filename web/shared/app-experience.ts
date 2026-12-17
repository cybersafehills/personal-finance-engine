// App Experience: which screen OneLedger opens on (docs/app-experiences/).
//
//   classic - the financial dashboard (Home). The default, and the fallback
//             whenever anything is missing, invalid, disabled or unknown.
//   express - Pay first: the financial action center.
//
// Not to be confused with lib/experience-mode.ts (Personal / Household /
// Business surfaces, derived from the active Space). App Experience is a
// per-person presentation preference only: it never grants or removes access
// to anything, never changes financial records, plans or permissions, and is
// never an authorization input.
//
// Pure and framework-free: shared by the web app (deno-tested) and the Expo
// app (jest). Every function here is total - it never throws on bad input.

export const APP_EXPERIENCES = ["classic", "express"] as const;
export type AppExperience = (typeof APP_EXPERIENCES)[number];

export const DEFAULT_APP_EXPERIENCE: AppExperience = "classic";

/** A stored or received value, validated. Anything unknown is `null` (never a route string). */
export function parseAppExperience(value: unknown): AppExperience | null {
  return value === "classic" || value === "express" ? value : null;
}

/**
 * The device override, as stored on one device. `"account"` (or anything
 * invalid) means "follow the account preference".
 */
export type DeviceExperienceSetting = AppExperience | "account";

export function parseDeviceSetting(value: unknown): DeviceExperienceSetting {
  return parseAppExperience(value) ?? "account";
}

export type ExperienceInputs = {
  /** The account-wide preference (profiles.app_experience); null = never chosen. */
  account: unknown;
  /** This device's override, if any. */
  device?: unknown;
  /** The App Experience rollout flag. Off = everyone is Classic. */
  featureEnabled: boolean;
  /** Whether Pay (the Express destination) is available to this person right now. */
  payAvailable: boolean;
};

export type ResolvedExperience = {
  /** What the person chose, after device > account precedence (for Settings). */
  selected: AppExperience;
  /** Where they came from, for the Settings copy. */
  source: "device" | "account" | "default";
  /** What actually applies at launch: Express only if it can really open. */
  effective: AppExperience;
  /** Set when `effective` differs from `selected`, for honest Settings copy. */
  fallbackReason: "feature_off" | "pay_unavailable" | null;
};

/**
 * Precedence: device override > account preference > Classic. Then the safe
 * fallback: Express needs the feature on AND Pay available, otherwise Classic.
 * Security, account setup and explicit navigation are decided by the caller
 * BEFORE this is consulted (see `startDestination`).
 */
export function resolveExperience(inputs: ExperienceInputs): ResolvedExperience {
  const device = parseDeviceSetting(inputs.device);
  const account = parseAppExperience(inputs.account);
  const selected: AppExperience = device !== "account" ? device : account ?? DEFAULT_APP_EXPERIENCE;
  const source = device !== "account" ? "device" : account ? "account" : "default";
  if (selected === "express" && !inputs.featureEnabled) {
    return { selected, source, effective: "classic", fallbackReason: "feature_off" };
  }
  if (selected === "express" && !inputs.payAvailable) {
    return { selected, source, effective: "classic", fallbackReason: "pay_unavailable" };
  }
  return { selected, source, effective: selected, fallbackReason: null };
}

export type LaunchContext = {
  /** Signed in, past MFA / lock / account setup. Nothing opens before this. */
  ready: boolean;
  /** An explicit, already validated destination (deep link, notification, shortcut, widget, typed URL). */
  explicitTarget: string | null;
  /** True only on an ordinary fresh launch (cold start / new browser session), never on resume. */
  freshLaunch: boolean;
  /** The screen currently shown. A launch only redirects from the start screen. */
  currentPath: string;
  /** The start screen path ("/" on both platforms). */
  homePath: string;
};

/**
 * Where an ordinary launch should go, or null to stay put. The order is the
 * routing precedence: security/setup > explicit navigation > resume > preference > Classic.
 */
export function startDestination(
  experience: AppExperience,
  ctx: LaunchContext,
  expressPath: string,
): string | null {
  if (!ctx.ready) return null;
  if (ctx.explicitTarget) return null;
  if (!ctx.freshLaunch) return null;
  if (ctx.currentPath !== ctx.homePath) return null;
  return experience === "express" ? expressPath : null;
}

// ---------------------------------------------------------------------------
// Feature discovery (reusable): one row per (person, feature key).

export const DISCOVERY_STATES = ["presented", "deferred", "dismissed", "completed"] as const;
export type DiscoveryState = (typeof DISCOVERY_STATES)[number];

export type DiscoveryRecord = {
  state: DiscoveryState;
  /** Bumped only when a genuinely new announcement warrants showing it again. */
  version: number;
  /** How many times it has been shown (bounded). */
  shownCount: number;
  /** ISO time of the last change. */
  updatedAt: string;
  /** ISO time it was first shown (the row's created_at), when known. */
  firstShownAt?: string;
};

export function parseDiscoveryState(value: unknown): DiscoveryState | null {
  return typeof value === "string" && (DISCOVERY_STATES as readonly string[]).includes(value)
    ? (value as DiscoveryState)
    : null;
}

/** The App Experience announcement, and its contextual Settings reminder. */
export const APP_EXPERIENCE_DISCOVERY = {
  key: "app_experience",
  version: 1,
  /** A deferred ("Maybe later") announcement may come back once, as the Settings card, after this long. */
  remindAfterMs: 3 * 24 * 60 * 60 * 1000,
  /** Never shown more than this many times in total. */
  maxShows: 2,
} as const;

export type DiscoverySurface = "announcement" | "settings";

/**
 * Conservative frequency policy:
 *  - The announcement shows once, to someone who has never seen it.
 *  - The Settings card shows to someone who has never seen anything, or who
 *    deferred at least `remindAfterMs` ago, and only up to `maxShows` in total.
 *  - Dismissed or completed: never again (for this version).
 *  - Nothing shows while the feature is off, during a blocking flow, or to
 *    someone who has already chosen an experience.
 */
export function discoveryEligible(
  surface: DiscoverySurface,
  record: DiscoveryRecord | null,
  ctx: { featureEnabled: boolean; payAvailable: boolean; alreadyChosen: boolean; busy: boolean; now: number },
  policy: { version: number; remindAfterMs: number; maxShows: number } = APP_EXPERIENCE_DISCOVERY,
): boolean {
  if (!ctx.featureEnabled || !ctx.payAvailable || ctx.alreadyChosen || ctx.busy) return false;
  // An older version's record does not count against a newer announcement.
  const current = record && record.version >= policy.version ? record : null;
  if (!current) return true;
  if (current.state === "dismissed" || current.state === "completed") return false;
  if (current.shownCount >= policy.maxShows) return false;
  if (surface === "announcement") return false; // shown once already
  if (current.state === "deferred") {
    const at = Date.parse(current.updatedAt);
    return Number.isFinite(at) && ctx.now - at >= policy.remindAfterMs;
  }
  // "presented" but never answered (app closed): the Settings card may remind once.
  return true;
}

/** The next record after an event. `shownCount` only grows on "presented". */
export function nextDiscoveryRecord(
  record: DiscoveryRecord | null,
  event: DiscoveryState,
  now: string,
  version: number = APP_EXPERIENCE_DISCOVERY.version,
): DiscoveryRecord {
  const base = record && record.version >= version ? record : null;
  const shownCount = (base?.shownCount ?? 0) + (event === "presented" ? 1 : 0);
  const firstShownAt = base?.firstShownAt ?? (event === "presented" ? now : undefined);
  // A final answer is never downgraded by a later "presented".
  if (base && (base.state === "dismissed" || base.state === "completed") && event === "presented") {
    return { ...base, shownCount, updatedAt: now };
  }
  return {
    state: event,
    version,
    shownCount: Math.min(shownCount, 99),
    updatedAt: now,
    ...(firstShownAt ? { firstShownAt } : {}),
  };
}

// ---------------------------------------------------------------------------
// The Pay suggestion: "Want OneLedger to open on Pay?", offered now and then
// when someone opens Pay, with a short animation of the difference.

const DAY_MS = 24 * 60 * 60 * 1000;

export const PAY_PROMPT = {
  key: "app_experience_pay_prompt",
  version: 1,
  /** At most once a week... */
  intervalMs: 7 * DAY_MS,
  /** ...for one month from the first time it was shown, then never again. */
  windowMs: 30 * DAY_MS,
  /** A hard cap on top of the window (a month holds at most five weekly slots). */
  maxShows: 5,
} as const;

/**
 * Whether the Pay suggestion may show now. Gentle by design:
 *  - never while the feature is off or Pay is unavailable, and never to someone
 *    who has already chosen an experience (Classic or Express) or uses Express;
 *  - "No thanks" (dismissed) or "Try it" (completed): never again;
 *  - at most once every `intervalMs`, only within `windowMs` of the first
 *    showing, and never more than `maxShows` times;
 *  - "Close" just waits for the next weekly slot.
 * Callers also show it at most once per app session.
 */
export function payPromptEligible(
  record: DiscoveryRecord | null,
  ctx: { featureEnabled: boolean; payAvailable: boolean; alreadyChosen: boolean; now: number },
  policy: { version: number; intervalMs: number; windowMs: number; maxShows: number } = PAY_PROMPT,
): boolean {
  if (!ctx.featureEnabled || !ctx.payAvailable || ctx.alreadyChosen) return false;
  const current = record && record.version >= policy.version ? record : null;
  if (!current) return true;
  if (current.state === "dismissed" || current.state === "completed") return false;
  if (current.shownCount >= policy.maxShows) return false;
  const first = current.firstShownAt ? Date.parse(current.firstShownAt) : NaN;
  if (Number.isFinite(first) && ctx.now - first >= policy.windowMs) return false;
  const last = Date.parse(current.updatedAt);
  if (!Number.isFinite(last)) return false;
  return ctx.now - last >= policy.intervalMs;
}

// ---------------------------------------------------------------------------
// Copy shared by both apps (English; the app's only shipped language today).

export const APP_EXPERIENCE_COPY = {
  settingTitle: "App Experience",
  settingIntro: "Choose what you want to see when you open OneLedger.",
  noChange:
    "Changing this only changes where OneLedger opens. Your records, plan and the features you can use stay exactly the same.",
  options: {
    classic: {
      label: "Classic",
      description: "Start with your financial dashboard and stay informed about your money.",
      opensOn: "Opens on Home",
    },
    express: {
      label: "Express",
      description: "Start with Pay and quickly access your everyday financial services.",
      opensOn: "Opens on Pay",
    },
  },
  announcement: {
    title: "Your OneLedger, your way.",
    body: "Prefer making payments over viewing your financial dashboard? Choose how OneLedger opens and switch whenever you want.",
    primary: "Explore app experiences",
    secondary: "Maybe later",
  },
  payPrompt: {
    title: "Want OneLedger to open on Pay?",
    body: "With Express, OneLedger starts on Pay instead of your dashboard. Your dashboard is still one tap away, and you can switch back anytime in Settings.",
    animationLabel:
      "A short animation: Classic opens on your financial dashboard; Express opens on Pay, with your payment actions first.",
    clipLabel:
      "A short recording of OneLedger: Classic opens on your financial dashboard and needs a tap on Pay; Express opens straight on Pay.",
    classic: "Classic",
    express: "Express",
    tryIt: "Try it",
    close: "Close",
    noThanks: "No thanks, don't suggest this again",
    tried: "Done. OneLedger will open on Pay from now on.",
    switchBack: "Switch back to Classic",
    switchedBack: "OK, OneLedger will keep opening on your dashboard.",
    error: "That didn't save. Check your connection and try again.",
  },
  settingsCard: {
    title: "Make it yours",
    body: "Choose whether OneLedger opens on your financial dashboard or directly on Pay.",
    action: "Show me how",
  },
  handoff:
    "OneLedger prepares payments and opens your provider's own menu. Your bank or mobile money provider completes the payment, so a payment only shows as successful once its confirmation arrives.",
  fallback: {
    feature_off: "Express isn't available right now, so OneLedger opens on Home.",
    pay_unavailable: "Pay isn't available for this Space right now, so OneLedger opens on Home.",
  },
} as const;
