// The journey's screens, in walking order: what each sky looks like, where the path runs and
// where Fold stands. Ids match web/shared/growth-flow.ts where the app already has a step.
// Wording here is the journey's own; the shared option labels stay as they are.
import type { FoldPose } from "@/components/brand/fold";
import { DAY_SKIES, NIGHT_SKIES } from "@/theme/journey-art";

import type { JourneyLook } from "./look";

export const JOURNEY_STEPS = [
  "welcome", "value", "intent", "challenges", "goals", "habits", "providers",
  "account", "verify", "name", "phone", "preferences", "lock", "ready", "plans",
] as const;
export type JourneyStepId = (typeof JOURNEY_STEPS)[number];

/** The sky at each step, by night or by day (the person chooses; see look.ts). */
export const skiesFor = (look: JourneyLook) => (look === "night" ? NIGHT_SKIES : DAY_SKIES);
export const skyAt = (step: number, look: JourneyLook) => skiesFor(look)[step];

/** Fold at each step: pose, centre x, how far below the path its feet are, and height. */
export const CAST: readonly (readonly [FoldPose, number, number, number])[] = [
  ["welcome", 126, 8, 232], ["guide", 268, 6, 138], ["thinking", 312, 6, 138], ["spending-review", 214, 6, 112], ["welcome", 78, 6, 116],
  ["spending-review", 66, 6, 116], ["guide", 278, 6, 122], ["welcome", 82, 4, 128], ["guide", 144, 6, 132], ["welcome", 298, 6, 122],
  ["thinking", 296, 6, 138], ["spending-review", 76, 6, 118], ["seated", 270, 8, 110], ["seated", 262, 10, 122], ["welcome", 106, 6, 100],
];

/** Where the feet are in each pose: centre and width, as parts of the picture's width. */
export const FEET: Record<FoldPose, readonly [number, number]> = {
  welcome: [0.44, 0.84], guide: [0.31, 0.56], thinking: [0.54, 0.9], "spending-review": [0.51, 0.95], seated: [0.62, 0.73],
};

/** The questions with a list of choices. Fold steps back on these when room is short. */
export const isListStep = (i: number): boolean => i >= 2 && i <= 6;

type Copy = { title: string; sub: string; cta: string; skip?: string };

export const COPY: Record<JourneyStepId, Copy> = {
  welcome: { title: "Your money has a story. Let's read\u00a0it.", sub: "OneLedger keeps your MoMo, bank and cash in one clear record.", cta: "Start my journey", skip: "I already have an account" },
  value: { title: "A message becomes a record", sub: "Tap the message to see what OneLedger does with it.", cta: "Track my money like this" },
  intent: { title: "Which way are you heading?", sub: "Pick the one that matters most today.", cta: "Continue" },
  challenges: { title: "What's in your way?", sub: "Choose up to 3 that sound like you.", cta: "Continue" },
  goals: { title: "Where do you want to get to?", sub: "Choose up to 3. You can change them later.", cta: "Continue" },
  habits: { title: "How do you keep track today?", sub: "Choose up to 3. No wrong answers here.", cta: "Continue" },
  providers: { title: "Where does your money live?", sub: "We only ask for the type. No numbers or balances.", cta: "Continue" },
  account: { title: "Keep what you've told\u00a0us", sub: "Create your account so your answers stay with you.", cta: "Create my account" },
  verify: { title: "Check your email", sub: "Enter the eight-digit code we sent you.", cta: "Confirm email" },
  name: { title: "What should we call you?", sub: "And where are you? This sets sensible defaults.", cta: "That's me" },
  phone: { title: "Add your mobile number", sub: "It completes your profile. It does not switch on automatic recording.", cta: "Save my number", skip: "Add it later" },
  preferences: { title: "How should your money read?", sub: "Set from your country. Change anything that looks wrong.", cta: "Looks right" },
  lock: { title: "Keep it for your eyes only", sub: "Ask for your face, fingerprint or passcode when OneLedger opens.", cta: "Turn on app lock", skip: "Not now" },
  ready: { title: "You've reached camp", sub: "Your profile so far. Automatic recording can wait until you want it.", cta: "See my plan options" },
  plans: { title: "Choose how far to climb", sub: "List prices. Checkout isn't available yet, so nothing is charged.", cta: "Continue to my finances" },
};

/** Only a step that must be answered is marked. One that can be skipped has its own Skip button. */
export type Need = "required";

/** Which steps must be answered to go on. The rest carry no mark. */
export const NEED: Partial<Record<JourneyStepId, Need>> = {
  intent: "required", account: "required", verify: "required", name: "required", preferences: "required",
};

export const NEED_LABEL: Record<Need, string> = { required: "Required" };

/** What to do before a required step's button wakes up. */
export const NEED_HINT = {
  intent: "Choose one to continue.",
  account: "Enter your email, then your password twice, to continue.",
  verify: "Enter the code from your email to continue.",
  name: "Enter your first name to continue.",
} as const;

/** Just above the welcome's main button (in cream, like the sign-in link below it), so the person knows what they are starting. */
export const WELCOME_TIME = "About 3 minutes";

/** The account's subtitle when the questions were skipped or none was answered: there is nothing of theirs to keep yet. */
export const ACCOUNT_SUB_NO_ANSWERS = "Create your account to start tracking your money.";

/** The optional measurement checkbox, on the account step so everyone who signs up sees it. */
export const ANALYTICS_CONSENT = {
  label: "Help improve onboarding by sharing product usage",
  text: "Help improve onboarding by sharing product usage. Optional; no financial records or credentials. Change it in Settings.",
} as const;
