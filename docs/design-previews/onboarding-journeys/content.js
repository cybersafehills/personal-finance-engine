/* The 15 steps every direction shares. Option ids and prices mirror the app:
   web/shared/growth-flow.ts and marketing/src/data/plans.ts. */
const INTENTS = [
  ["personal_finances", "Manage my own money"],
  ["understand_spending", "Understand my spending"],
  ["household", "Run a household"],
  ["business", "Organise a business"],
  ["multiple_wallets", "Keep several wallets together"],
  ["build_habits", "Build better money habits"],
];
const CHALLENGES = [
  ["where_money_goes", "Knowing where it goes"],
  ["momo_tracking", "Keeping up with mobile money"],
  ["multiple_accounts", "Too many accounts to check"],
  ["stay_in_budget", "Staying within a budget"],
  ["save_consistently", "Saving every month"],
  ["recurring_expenses", "Remembering regular bills"],
];
const GOALS = [
  ["spend_intentionally", "Spend with intention"],
  ["save_more", "Save more, more often"],
  ["understand_patterns", "See my money patterns"],
  ["organise_accounts", "Get my accounts in order"],
  ["prepare_future", "Be ready for big costs"],
];
const HABITS = [
  ["momo_messages", "I scroll my MoMo messages"],
  ["bank_app", "My banking app"],
  ["notes_spreadsheet", "Notes or a spreadsheet"],
  ["other_app", "Another finance app"],
  ["manual_records", "A notebook"],
  ["no_tracking", "I don't really track it"],
];
const PROVIDERS = [
  ["mtn_momo", "MTN MoMo"],
  ["airtel_money", "Airtel Money"],
  ["bank", "A bank account"],
  ["cash", "Cash"],
  ["other", "Something else"],
];
const PRICES = {
  personal: { weekly: 1000, monthly: 4000, yearly: 48000 },
  vip: { weekly: 1500, monthly: 6000, yearly: 72000 },
  business: { monthly: 15000, yearly: 180000 },
};

/* short = the label used when an answer is played back later. */
const STEPS = [
  { id: "welcome", type: "welcome", title: "Your money has a story. Let's read it.", sub: "OneLedger keeps your MoMo, bank and cash in one clear record.", cta: "Start my journey" },
  { id: "demo", type: "demo", title: "A message becomes a record", sub: "Tap the message to see what OneLedger does with it.", cta: "That's useful" },
  { id: "intent", type: "single", title: "What brings you here?", sub: "Pick the one that matters most today.", options: INTENTS, short: "Here to" },
  { id: "challenges", type: "multi", title: "What's the hard part?", sub: "Choose any that sound like you.", options: CHALLENGES, short: "Hard part" },
  { id: "goals", type: "multi", title: "Where do you want to get to?", sub: "Choose your destinations. You can change them later.", options: GOALS, short: "Goal" },
  { id: "habits", type: "multi", title: "How do you keep track today?", sub: "No wrong answers here.", options: HABITS, short: "Today" },
  { id: "providers", type: "multi", title: "Where does your money live?", sub: "We only ask for the type. No numbers or balances.", options: PROVIDERS, short: "Money in" },
  { id: "account", type: "account", title: "Keep what you've told us", sub: "Create your account so your answers stay with you.", cta: "Create my account" },
  { id: "verify", type: "verify", title: "Check your email", sub: "Enter the six-digit code we sent you.", cta: "Confirm email" },
  { id: "name", type: "name", title: "What should we call you?", sub: "And where are you? This sets sensible defaults.", cta: "That's me" },
  { id: "phone", type: "phone", title: "Add your mobile number", sub: "It completes your profile. It does not switch on automatic recording.", cta: "Save my number", skip: "Add it later" },
  { id: "prefs", type: "prefs", title: "How should your money read?", sub: "Set from your country. Change anything that looks wrong.", cta: "Looks right" },
  { id: "lock", type: "lock", title: "Keep it for your eyes only", sub: "Ask for your face, fingerprint or passcode when OneLedger opens.", cta: "Turn on app lock", skip: "Not now" },
  { id: "ready", type: "ready", title: "{name}, your ledger is ready", sub: "Here is what you built. Automatic recording can wait until you want it.", cta: "See my plan options" },
  { id: "plans", type: "plans", title: "Choose how far to go", sub: "Try Personal or VIP free for 7 days.", cta: "Start 7-day free trial", skip: "Continue on Free" },
];

/* What the preview starts with, so the storyboard shows believable answers. */
const SAMPLE = {
  intent: ["personal_finances"],
  challenges: ["where_money_goes", "momo_tracking"],
  goals: ["save_more"],
  habits: ["momo_messages"],
  providers: ["mtn_momo", "bank"],
  first: "Aline", last: "Uwase", email: "aline@example.com",
  country: "Rwanda", language: "English", phone: "788 123 456",
  currency: "RWF", zone: "Kigali", interval: "monthly", plan: "vip", demo: true,
};
