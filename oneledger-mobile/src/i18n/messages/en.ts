import { COMPANY_LINE } from "../../../../web/shared/company";

// The English words: the source every other language is checked against. A French or
// Kinyarwanda catalog has exactly this shape (see ../messages.ts), so a key added here and
// forgotten in French fails the type check instead of silently showing English.
//
// Scope today: the onboarding journey (welcome, questions, sign-up, email code, account
// setup, plans), sign-in and the messages they show. The rest of the app follows section
// by section.

const en = {
  common: {
    companyLine: COMPANY_LINE,
    back: "Back",
    change: "Change",
    close: "Close",
    continue: "Continue",
    notConnected: "This build isn't connected to OneLedger yet.",
    language: "Language",
    email: "Email",
    password: "Password",
    confirmPassword: "Confirm password",
    confirmPasswordPlaceholder: "Type it again",
    emailPlaceholder: "Enter your email",
    privacyPolicy: "Read our Privacy Policy",
    showPassword: "Show password",
    hidePassword: "Hide password",
    showConfirmPassword: "Show confirm password",
    hideConfirmPassword: "Hide confirm password",
    done: "Done",
  },

  /** The words on each step of the drawn journey. */
  steps: {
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
  } as Record<
    "welcome" | "value" | "intent" | "challenges" | "goals" | "habits" | "providers" | "account" | "verify" | "name" | "phone" | "preferences" | "lock" | "ready" | "plans",
    { title: string; sub: string; cta: string; skip?: string }
  >,

  /** The journey's words for the shared question options (web/shared/growth-flow.ts ids). */
  wording: {
    personal_finances: "Manage my own money",
    understand_spending: "Understand my spending",
    household: "Run a household",
    business: "Organise a business",
    multiple_wallets: "Keep several wallets together",
    build_habits: "Build better money habits",
    where_money_goes: "Knowing where it goes",
    momo_tracking: "Keeping up with mobile money",
    multiple_accounts: "Too many accounts to check",
    stay_in_budget: "Staying within a budget",
    save_consistently: "Saving every month",
    recurring_expenses: "Remembering regular bills",
    separate_business: "Keeping business money apart",
    shared_finances: "Money we share",
    spend_intentionally: "Spend with intention",
    save_more: "Save more, more often",
    understand_patterns: "See my money patterns",
    organise_accounts: "Get my accounts in order",
    household_expenses: "Keep home costs in hand",
    prepare_future: "Be ready for big costs",
    business_organisation: "Get the business in order",
    momo_messages: "I scroll my MoMo messages",
    bank_app: "My banking app",
    notes_spreadsheet: "Notes or a spreadsheet",
    other_app: "Another finance app",
    manual_records: "A notebook",
    no_tracking: "I don't really track it",
    mtn_momo: "MTN MoMo",
    airtel_money: "Airtel Money",
    bank: "A bank account",
    cash: "Cash",
    other: "Something else",
  },

  /** Short forms, painted on the signpost beside the path. Keep them short. */
  sign: {
    personal_finances: "My money", understand_spending: "Spending", household: "Home",
    business: "Business", multiple_wallets: "Wallets", build_habits: "Habits",
  },

  frame: {
    /** The bar on the welcome and the example, which show no count. */
    gettingStarted: "Getting started",
    question: (n: number, total: number) => `Question ${n} of ${total}`,
    step: (n: number, total: number) => `Step ${n} of ${total}`,
    required: "Required",
    /** The same word as a screen reader hears it, after the bar's label. */
    requiredSpoken: "required",
    skipToSignUp: "Skip to sign-up",
    skipToSignUpHint: "Leaves the questions and goes to creating your account",
    nightLook: "Night look",
    toDay: "Switches to the day look",
    toNight: "Switches to the night look",
  },

  questions: {
    skipQuestion: "Skip this question",
    /** Above the welcome's main button. */
    time: "About 3 minutes",
    intentHint: "Choose one to continue.",
    choiceLimit: (max: number) => `Choose up to ${max}. Tap one you chose to remove it.`,
    chooseUpTo: (max: number) => `Choose up to ${max}.`,
    chooseUpToSkippable: (max: number) => `Choose up to ${max}. You can skip this.`,
    chooseAnySkippable: "Choose any that apply. You can skip this.",
    draftNotSaved: "Your progress could not be saved on this phone. Try again before continuing.",
    choicesNotSaved: "Your choices could not be saved. Try again.",
    consentLabel: "Help improve onboarding by sharing product usage",
    consent: "Help improve onboarding by sharing product usage. Optional; no financial records or credentials. Change it in Settings.",
  },

  demo: {
    readLabel: "Read the example MoMo message",
    readHint: "Shows the record OneLedger makes from it",
    from: "MoMo message (example)",
    body: "TxId 4471. Your payment of 12,500 RWF to Simba Supermarket has been completed.",
    category: "Groceries, today 18:04",
    amount: "−12,500",
    budget: "Groceries: RWF 62,000 of 100,000 this month",
    waiting: "Waiting for your tap",
  },

  fields: {
    changeLabel: (label: string, current: string) => `Change ${label.toLowerCase()}, now ${current}`,
  },

  signUp: {
    /** The account step when there are no answers to keep. */
    subNoAnswers: "Create your account to start tracking your money.",
    hint: "Enter your email, then your password twice, to continue.",
    passwordPlaceholder: "Choose a password",
    alreadyHave: "Already have an account? Sign in",
    passwordHint: (min: number) => `At least ${min} characters, including a letter and a number.`,
    failed: "Couldn't finish creating your account. Check your email before trying again, in case a code was sent.",
  },

  /** The plain sign-up screen, used when the drawn journey is off. */
  plainSignUp: {
    title: "Create your account",
    sub: "Start in a minute. We'll email you a code to confirm your address.",
    emailPlaceholder: "you@example.com",
    failedTitle: "Couldn't create your account",
    submit: "Create account",
    haveAccount: "Already have an account?",
  },

  verify: {
    hint: "Enter the code from your email to continue.",
    sentTo: (digits: number, email: string) => `We sent an ${digits}-digit code to ${email}.`,
    fromEmail: "Enter the code from the email we sent you.",
    usedLink: "I used the link: sign in",
    codeLabel: "Verification code",
    resend: "Send a new code",
    resendIn: (seconds: number) => `Send a new code in ${seconds}s`,
    sent: "A new code is on its way.",
    verifyFailed: "Couldn't verify this code. Check your connection and try again.",
    resendFailed: "Couldn't request a new code. Check your connection and try again.",
  },

  signIn: {
    title: "Welcome back",
    sub: "Sign in to see your money.",
    passwordPlaceholder: "Your password",
    codeLabel: "Enter the code from your email",
    forgot: "Forgot password?",
    submit: "Sign in",
    tryAgain: "Try again",
    newHere: "New here?",
    create: "Create an account",
    missing: "Enter your email and password.",
    unreachableTitle: "Couldn't sign in",
    unreachable: "Check your connection and try again.",
    tooManyTitle: "Too many attempts",
    waitMinute: "Try again in a minute.",
    waitMinutes: "Try again in a few minutes.",
    incorrect: "Email or password is incorrect.",
    notConnectedTitle: "Not connected",
    notConnectedDev: "This build isn't connected to OneLedger yet. Add the EXPO_PUBLIC_ values to .env.local and restart.",
  },

  /** The second step of signing in, with an authenticator app. */
  mfa: {
    title: "Confirm it's you",
    sub: "Enter the 6-digit code from your authenticator app.",
    code: "Code",
    help: "You can paste the code, or use your phone's autofill.",
    verify: "Verify",
    lost: "Lost your authenticator? Sign in on the OneLedger website and use a recovery code.",
    signOut: "Sign out",
    failed: "Couldn't verify the code. Check your connection and try again.",
  },

  /** Refusals while signing up or checking the code. */
  registration: {
    invalidEmail: "Enter a valid email address.",
    passwordShort: (min: number) => `Use at least ${min} characters for your password.`,
    passwordLong: (max: number) => `Use no more than ${max} characters for your password.`,
    passwordMix: "Include at least one letter and one number in your password.",
    passwordsDiffer: "Passwords don't match.",
    tooMany: "Too many attempts. Wait a minute, then try again.",
    stronger: (min: number) => `Use a stronger password with at least ${min} characters.`,
    createFailed: "We couldn't create your account. Try again.",
    codeWrong: "That code is wrong or has expired. Check it, or ask for a new one.",
    codeFailed: "We couldn't check that code. Try again.",
  },

  setup: {
    nameHint: "Enter your first name to continue.",
    leaveTitle: "Leave setup?",
    leaveMessage: "Your account is saved. Sign in again any time to finish setting up.",
    stay: "Stay",
    leave: "Sign out",
    firstName: "First name",
    lastName: "Last name (optional)",
    country: "Country",
    mobileNumber: "Mobile number",
    mobileHelp: "Optional. We don't send a code to check it.",
    checkNumber: (example: string) => `Check the number. It should look like ${example}.`,
    currency: "Currency",
    timeZone: "Time zone",
    intentTitle: "What brings you here?",
    intentSub: "This shapes what you see. You can change it later.",
    intentLabel: "How you will use OneLedger",
    lockFailed: "App lock was not turned on. Try again, or choose Not now.",
    readyTitle: (name: string) => `${name}, you've reached camp`,
    continueToFinances: "Continue to my finances",
    setUpRecording: "Set up automatic recording",
    usingItFor: "Using it for",
    appLock: "App lock",
    on: "On",
    off: "Off",
    accountTitle: "Which account are your messages for?",
    accountSub: "Automatic recording reads MTN MoMo messages in RWF. Add that account now; others can follow.",
    addAccount: "Add account and continue",
    skipForNow: "Skip for now",
    accountName: "Account name",
    accountHelp: "MTN MoMo, money in RWF.",
    defaultAccountName: "MTN MoMo (Primary)",
    stepFailed: "Couldn't save this step. Please try again.",
    accountsUnchecked: "Couldn't check your accounts. Please try again.",
  },

  /** Messages from saving the setup answers. */
  saving: {
    firstName: "Enter a first name of 80 characters or fewer.",
    lastName: "Last name must be 80 characters or fewer.",
    profile: "Could not save your profile. Try again.",
    number: "Could not save your number. Try again, or add it later.",
    preferences: "Could not save your preferences. Try again.",
    intent: "Could not save your choice. Try again.",
    finish: "Could not finish setup. Try again.",
    accountName: "Give the account a name.",
    accountKind: "Choose the kind of account.",
    currency: "Choose a currency.",
    account: "Could not create the account. Try again.",
  },

  plans: {
    billing: "Billing",
    plan: "Plan",
    per: (price: string, unit: string) => `${price} per ${unit}`,
    notAvailable: "Not available",
    nothingCharged: "Nothing is charged here. Subscribe when you are ready in Settings, under Plan & billing.",
    terms: "Terms",
    privacy: "Privacy notice",
    openFailed: "Couldn't open that page. Please try again.",
    intervals: { weekly: "Weekly", monthly: "Monthly", yearly: "Yearly" },
    units: { weekly: "week", monthly: "month", yearly: "year" },
    /** Why a plan is suggested (features/growth/recommendation.ts). Plan names stay as sold. */
    reasons: {
      business: "Business adds cash-flow analysis for your business and up to 3 people, including you.",
      vipShared: "VIP includes a Shared Space for a partner or family.",
      vipForecast: "VIP includes cash-flow forecasting to prepare for future expenses.",
      vipWallets: "VIP adds multi-wallet intelligence and removes the wallet limit.",
      personal: "Personal covers everyday spending, budgets and savings goals.",
      chose: (plan: string) => `You chose ${plan}.`,
    },
    benefits: {
      personal: ["Up to 5 wallets", "5 budgets · 3 savings goals", "Unlimited transaction history", "Everyday insights & reports"],
      vip: ["Unlimited wallets, budgets & goals", "A Shared Space for your household", "Unusual-payment insights", "Cash-flow forecasting"],
      business: ["Everything in VIP", "Business cash-flow analysis", "Up to 3 people, including you", "Team roles & access"],
    },
  },

  options: {
    countries: {
      RW: "Rwanda", KE: "Kenya", UG: "Uganda", TZ: "Tanzania", BI: "Burundi", CD: "DR Congo",
      ZA: "South Africa", GB: "United Kingdom", US: "United States", FR: "France",
    },
    intents: {
      personal: { label: "Personal", help: "Just my own money" },
      household: { label: "Household", help: "Share with family" },
      business: { label: "Business", help: "Track a shop or company" },
    },
    /** Only the zones whose name changes between languages; the others show the list's own label. */
    timezones: {
      "Africa/Kigali": "Kigali (Rwanda)",
      "Africa/Nairobi": "Nairobi (East Africa)",
      "Africa/Kampala": "Kampala (Uganda)",
      "Africa/Dar_es_Salaam": "Dar es Salaam (Tanzania)",
      "Africa/Bujumbura": "Bujumbura (Burundi)",
      "Africa/Lubumbashi": "Lubumbashi (DR Congo)",
      "Africa/Lagos": "Lagos (West Africa)",
      "Africa/Johannesburg": "Johannesburg (South Africa)",
      "Africa/Cairo": "Cairo (Egypt)",
      "America/New_York": "New York (Eastern)",
      "America/Chicago": "Chicago (Central)",
      "America/Denver": "Denver (Mountain)",
      "America/Los_Angeles": "Los Angeles (Pacific)",
    },
  },
};

export default en;
export type Messages = typeof en;
