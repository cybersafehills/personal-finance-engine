// Words for partners, referrals, welcome and the older sign-up screens. English is the source; French must have the same shape, or tsc fails.
//
// Words that come from shared lists (web/shared, marketing) are looked up by id: English tables
// repeat the shared list's own words, French translates them.
import {
  creditsLine, creditsOf, creditSteps, daysOf, freeDays, shareText, stepReward, invitationText, offerBlurb, offerRules, offerTitle, qualifyText, rewardPlanLabel, rewardState, rewardTitle, shareMessage,
  type ReferralInvitation, type ReferralOffer, type ReferralReward, type ReferralSummary, type RewardPlan,
} from "../../../../web/shared/referrals";

import { CHALLENGE_OPTIONS, GOAL_OPTIONS, HABIT_OPTIONS, INTENT_OPTIONS, PROVIDER_OPTIONS, STEPS } from "../../../../web/shared/growth-flow";
import { PREVIEW_POINTS } from "../../features/growth/preview";

/** English tables built from the shared lists themselves, so they can't drift. */
const table = (pairs: readonly (readonly [string, string])[]): Record<string, string> => Object.fromEntries(pairs);
const same = (words: readonly string[]): Record<string, string> => table(words.map((w) => [w, w] as const));

const en = {

  partners: {
    previewNotice: "Design preview · fictional offers, not redeemable",
    sponsoredSee: (brand: string) => `Sponsored. See ${brand}'s offer`,
    viewOffer: "View offer",
    dismissHome: "Dismiss Home promotion for seven days",
    sponsored: "Sponsored",
    sponsoredExample: "Sponsored · example",
    guideOpen: "A guide is open",
    noEligible: "No eligible example offer matches your language, interests and hidden brands",
    notLoaded: "Essential content has not loaded yet",
    waiting: "Sponsored preview is waiting",
    hiddenNote: (why: string) => `${why}. Real placements stay hidden in this state.`,
    offerOf: (n: number, count: number) => `Offer ${n} of ${count}`,
    showOffer: (n: number, count: number) => `Show offer ${n} of ${count}`,
    closeOffer: "Close offer",
    close: "Close",
    exampleEnds: "Example offer, ends",
    validUntil: "Valid until",
    disclosure: "Financial promotion disclosure",
    readFull: "Read the full offer",
    exampleDestination: "This is an example destination. No external visit, redemption, payment or data sharing takes place.",
    linkFailed: "That link could not be opened. Try again in a moment.",
    website: "Website",
    getApp: "Get the app",
    previewDestination: "Preview provider destination",
    visit: (brand: string) => `Visit ${brand}`,
    opensHost: (host: string) => `Opens ${host} in your browser`,
    opens: (host: string) => `Opens ${host}`,
    brandLink: (brand: string, link: string) => `${brand} ${link.toLowerCase()}`,
    offerImage: (brand: string) => `${brand} offer image`,
    /** Why nothing shows (model.ts). */
    off: "Sponsored content is off.",
    homeOff: "Home promotions are off. Offers & Partners remains available.",
    homeFirstVisit: "No Home promotion during the first three sessions.",
    homeDailyCap: "Daily limit reached: no additional Home promotion today.",
    homeWeeklyCap: "Weekly limit reached: three Home exposures this week.",
    homePaused: (day: string) => `Home promotions paused until ${day}.`,
    placementOff: (label: string) => `${label} placement is switched off by the platform.`,
    firstVisit: "No promotions during the first three sessions.",
    dailyCap: "Daily limit reached: no additional promotion today.",
    weeklyCap: "Weekly limit reached: three exposures this week.",
    placements: { home: "Home", "pay-person": "Pay a person", "pay-merchant": "Pay a merchant", plan: "Plan", transactions: "Transactions" } as Record<string, string>,
    /** Offer categories and languages, by their stored value. */
    categories: same(["Connectivity", "Learning", "Banking"]),
    languages: same(["English", "Kinyarwanda"]),
    all: "All",
    offersTitle: "Offers & Partners",
    noneTitle: "No partner offers are available",
    noneBody: "The placement design is not enabled.",
    offersSub: "Useful benefits to explore, with sponsorship always clear.",
    preferences: "Preferences",
    searchLabel: "Search offers",
    searchPlaceholder: "Search a brand or benefit",
    noMatch: "No offers match",
    noMatchBody: "Try another category or search, or review your language and hidden brands.",
    reviewPreferences: "Review preferences",
    paidNote: "A paid placement is not a OneLedger recommendation or a product guarantee. Your financial records are not used to select these examples.",
    prefsTitle: "Offer preferences",
    prefsOff: "No sponsored offers are available right now.",
    prefsSub: "Choose what is useful to you.",
    homePromotions: "Home promotions",
    homePromotionsHint: "Turn off Home cards while keeping the offers hub.",
    interests: "Your chosen interests",
    interestsHelp: "Optional. With none selected, examples use the chosen country and language only.",
    countryLanguage: "Country & language",
    countryLanguageHelp: "Rwanda · chosen pilot context, not inferred from your transactions.",
    hiddenBrands: "Hidden brands",
    noHidden: "You haven’t hidden any brands.",
    partnerBrand: "Partner brand",
    unhide: "Unhide",
    unhideBrand: (brand: string) => `Unhide ${brand}`,
    brandWord: "brand",
    criteria: "Balances, transaction history, income, debt and financial distress are not advertising criteria. These preview preferences stay in this app session.",
    viewOffers: "View offers",
    offer: "Offer",
    atAGlance: "At a glance",
    whoFor: "Who it is for",
    exampleOfferEnds: "Example offer ends",
    availableIn: "Available in",
    offerTerms: "Offer terms",
    tapTerms: "Tap Offer terms to read them in full.",
    whyOffer: "Why this offer?",
    selectedInterest: (category: string) => `You selected ${category} as an interest.`,
    exampleMatches: "The chosen country and language match this example.",
    matches: "It matches your country and language.",
    notUsed: " Your balance and financial records were not used.",
    changePreferences: "Change preferences",
    paidShort: "A paid placement is not a OneLedger recommendation or a product guarantee.",
    hideBrand: "Hide this brand",
    partnerOffer: "Partner offer",
    unavailable: "This offer is unavailable",
    unavailableBody: "It may have ended, been hidden, or no longer match your context.",
    browseOffers: "Browse offers",
    previewUnavailable: "Preview unavailable",
    previewDevOnly: "This design preview is available only in development.",
    previewTitle: "Partner placement preview",
    previewSub: "Review the approved concept inside the mobile app.",
    previewHeading: "A useful offer, after the essentials",
    previewBody: "A slim banner above Recent transactions on Home, paired square cards under the Pay forms and a slim bar in Plan. Offers & Partners opens from More. Payment and ledger screens stay clear.",
    previewHome: "Preview on my Home screen",
    browseExamples: "Browse example offers",
    resetPreview: "Reset preview choices",
    turnOffPreview: "Turn off placement preview",
  },

  referrals: {
    title: "Invite friends",
    loading: "Loading invitations",
    loadFailed: "Invitations couldn’t load",
    unavailable: "Invitations are unavailable. Please try again later.",
    what: "Invitations",
    codesForNew: "Codes are for people who are new to OneLedger. You can still invite friends of your own.",
    earned: (days: number) => `Free days earned: ${days}`,
    plainShare: (website: string) => `I use OneLedger to keep track of my money. Have a look: ${website}`,
    shareOneLedger: "Share OneLedger",
    /** The share card's title; the giveaway banner above already carries the offer. */
    yourInvitation: "Your invitation",
    /** OneLedger's own banners: the giveaway on Invite friends and the Invite promotion elsewhere. */
    house: {
      label: "From OneLedger",
      kicker: "Invite & earn",
      cta: "Start inviting",
      shareKicker: "Invite friends",
      shareBody: "Know someone who would find OneLedger useful? Send them your invitation.",
      shareCta: "Invite a friend",
      body: (o: ReferralOffer): string => {
        const plan = rewardPlanLabel(o.plan);
        const who = o.maxRewards === 1 ? "Your first friend who gets going" : "Every friend who gets going";
        const body = o.friendDays && o.referrerDays
          ? `${who} earns you ${freeDays(o.referrerDays)} of ${plan}. Every friend you invite gets ${daysOf(o.friendDays)}.`
          : o.referrerDays ? `${who} earns you ${freeDays(o.referrerDays)} of ${plan}.` : `Your friends get ${freeDays(o.friendDays)} of ${plan} once they get going.`;
        const credits = creditsLine(o);
        return credits ? `${body} ${credits}` : body;
      },
      giveaway: "Giveaway",
      ends: (date: string) => ` · ends ${date}`,
      forYouFirst: "free for you, for your first friend",
      forYouEach: "free for you, for each friend",
      forFriend: "free for your friend",
      creditsAfter: "for you, for each friend after that",
      creditsEach: "for you, for each friend",
      credits: (n: number) => `+${creditsOf(n)}`,
      bonus: (friends: number) => `bonus for ${friends} friends`,
      a11y: (o: ReferralOffer, bonus: { days: number; friends: number } | null, ends: string | null): string => {
        const plan = rewardPlanLabel(o.plan);
        return `Giveaway. ${offerTitle(o)}.${o.referrerDays ? ` You get ${daysOf(o.referrerDays)} of ${plan} ${o.maxRewards === 1 ? "for your first friend" : "per friend"}.` : ""}${o.friendDays ? ` Your friend gets ${daysOf(o.friendDays)} of ${plan}.` : ""}${o.creditsPerFriend ? ` ${creditsLine(o)}` : ""}${bonus ? ` Bonus: ${daysOf(bonus.days)} more for ${bonus.friends} friends.` : ""}${ends ? ` Ends ${ends}.` : ""}`;
      },
    },
    noOffer: "No offer is running right now, but you can still tell someone about OneLedger.",
    yourCodeLabel: (spelled: string) => `Your code: ${spelled}`,
    yourCode: "Your code",
    shareInvitation: "Share invitation",
    hideQr: "Hide QR code",
    showQr: "Show a QR code",
    qrLabel: "QR code for your OneLedger invitation",
    qrCaption: "Your friend points their phone camera here to open your invitation.",
    shareFailed: "Sharing isn’t available right now. Press and hold your code to copy it.",
    youAndThem: (mine: string, plan: string, theirs: string) => `You get ${mine} of ${plan} and they get ${theirs}.`,
    youGet: (days: string, plan: string) => `You get ${days} of ${plan}.`,
    theyGet: (days: string, plan: string) => `They get ${days} of ${plan}.`,
    shareCode: "Share your code",
    shareCodeDetail: "Send it to someone who is new to OneLedger.",
    theyJoin: "They join and use it",
    theyJoinDetail: (qualify: string) => `Your friend adds your code, then they ${qualify}.`,
    daysAdded: "The free days are added",
    daysAndCredits: "Days and credits are added",
    daysAddedDetail: (reward: string) => `${reward} There is nothing to claim.`,
    /** Step 3 of a free-days offer, with what friends past the limit bring. */
    stepReward: (o: ReferralOffer): string => stepReward(o),
    /** "Every friend after your first earns you 5 credits.", or null. */
    creditsLine: (o: ReferralOffer): string | null => creditsLine(o),
    creditsToUse: (n: number) => `${creditsOf(n)} to use`,
    creditsNext: (date: string) => `For statements, reports and more. The next expire on ${date}.`,
    creditsEarned: (n: number) => `You've earned ${creditsOf(n)} from friends.`,
    howItWorks: "How it works",
    yourFriends: "Your friends",
    joined: "Joined",
    gettingStarted: "Getting started",
    counted: "Counted",
    statLabel: (label: string, n: number) => `${label}: ${n}`,
    bonus: (days: string, friends: number) => `Bonus: ${days} more at ${friends} friends`,
    neverTell: "We never tell you who joined or what they do with their money.",
    of: (shown: number, total: number) => `${shown} of ${total}`,
    meterLabel: (label: string, shown: number, total: number) => `${label}, ${shown} of ${total}`,
    transactionsRecorded: "Transactions recorded",
    daysUsed: "Days used",
    until: (date: string) => `You have until ${date}.`,
    invited: "Did someone invite you?",
    enterToEarn: (days: string, plan: string) => `Enter their code to earn ${days} of ${plan}.`,
    enterToThank: "Enter their code so we know who to thank.",
    whoInvited: "Who invited you",
    codeHelp: "Their code, or paste the whole link.",
    useCode: "Use code",
    rules: "The rules",
    problems: {
      unrecognised: "That doesn’t look like a OneLedger code. Codes have 8 letters and numbers.",
      refused: "That code can’t be used. It may be from an old offer, or your account may not be new enough.",
      offline: "We couldn’t check that code. Check your connection and try again.",
    },
    hintWaiting: "Your free days are waiting. See what is left to do.",
    hintAddCode: "Invited by a friend? Add their code.",
    /** The shared sentences (web/shared/referrals.ts). French writes its own. */
    planLabel: (plan: RewardPlan | null): string => rewardPlanLabel(plan),
    daysOf: (n: number): string => daysOf(n),
    offerTitle: (o: ReferralOffer): string => offerTitle(o),
    /** The line under the title when the campaign has no message of its own. */
    offerBlurb: (o: ReferralOffer): string => offerBlurb(o),
    /** The three steps of a credits campaign. */
    creditSteps: (o: ReferralOffer): [string, string][] => creditSteps(o),
    qualifyText: (o: ReferralOffer): string => qualifyText(o),
    offerRules: (o: ReferralOffer, formatDate: (iso: string) => string): string[] => offerRules(o, formatDate),
    shareMessage: (s: Pick<ReferralSummary, "offer" | "code" | "url">): string => shareMessage(s),
    /** The invitation without its link, for share sheets that carry the link as a card. */
    shareText: (s: Pick<ReferralSummary, "offer" | "code">): string => shareText(s),
    rewardTitle: (r: ReferralReward): string => rewardTitle(r),
    rewardState: (r: ReferralReward, formatDate: (iso: string) => string): string => rewardState(r, formatDate),
    invitationText: (i: ReferralInvitation): { title: string; detail: string } => invitationText(i),
  },

  growth: {
    nextSteps: "Your next steps",
    reviewGoals: "Review my goals and preferences",
    /** Activation tasks (web/shared/growth-profile.ts), by their English words. */
    tasks: same([
      "Add your first wallet", "Start with your MTN MoMo wallet.", "Start with a bank wallet.", "Choose an account you use. Add only a balance you know.",
      "Record your first transaction", "Record real income or spending to start your financial picture.",
      "Make your first budget", "Set an amount that works for you.", "Set a savings goal", "Choose a goal and your own target.",
    ]),
    prefsTitle: "Your goals and preferences",
    prefsSub: "These choices guide suggestions. They never create accounts, move money or change your subscription.",
    prefsLoading: "Loading your preferences…",
    prefsNone: "You have no saved onboarding preferences yet.",
    shareUsage: "Share product usage to help improve onboarding",
    turningOff: "Optional. Turning this off deletes collected onboarding events and stops future collection.",
    savePrefs: "Save preferences",
    saved: "Your preferences are saved. Your subscription has not changed.",
    saveFailed: "Couldn't save your preferences. Try again.",
    /** The shared question titles and options (web/shared/growth-flow.ts), by id. */
    stepTitles: table(STEPS.map((step) => [step.id, step.title] as const)),
    options: table([...INTENT_OPTIONS, ...CHALLENGE_OPTIONS, ...GOAL_OPTIONS, ...HABIT_OPTIONS, ...PROVIDER_OPTIONS].map((o) => [o.id, o.label] as const)),
    /** The preview points (features/growth/preview.ts), by their English words. */
    previewPoints: same(Object.values(PREVIEW_POINTS).flat()),
    helpImprove: "Help improve onboarding by sharing product usage",
    offByDefault: "Optional and off by default. No financial records or credentials are collected. Change this later in Settings.",
    chooseAny: "Choose any that apply. You can skip this.",
    illustration: "An illustration of what OneLedger offers. It uses none of your data.",
    youSaid: "You said",
    suggested: "Suggested plan",
    wouldSuggest: (plan: string, reason: string) => `Based on your answers we would suggest ${plan}: ${reason}`,
    useBack: "You can use Back to change your goals and account choices.",
    noRecords: "Optional. No financial records, amounts or credentials are included.",
    plan: "Plan",
    billingInterval: "Billing interval",
    nothingStarted: "Nothing is charged here and no plan is started.",
    createAccount: "Create my account",
  },

  welcome: {
    pages: [
      { title: "All your money, one clear ledger", text: "See your balances and every transaction in one place." },
      { title: "Less typing for MoMo", text: "Connect your phone, and supported messages can be added without typing." },
      { title: "Know where you stand", text: "Set a budget and see how your month is going." },
    ] as readonly { title: string; text: string }[],
    groceries: "Groceries",
    received: "Received",
    momoMessage: "MoMo message",
    inLedger: "In your ledger",
    monthlyBudget: "Monthly budget",
    used: "67% used",
    left: "RWF 106,000 left",
    page: (n: number, total: number) => `Page ${n} of ${total}`,
    next: "Next",
    createAccount: "Create account",
    haveAccount: "I already have an account",
  },

  /** The plain screens used when the journey flags are off. */
  plain: {
    signUpTitle: "Create your account",
    signUpSub: "Start in a minute. We'll email you a code to confirm your address.",
    notConnected: "Not connected",
    createFailed: "Couldn't create your account",
    createAccount: "Create account",
    alreadyHave: "Already have an account?",
    signIn: "Sign in",
    checkEmail: "Check your email",
    verifyContinue: "Verify and continue",
    openedLink: "Opened the link in the email instead?",
    signOut: "Sign out",
    loading: "Loading",
    stepOf: (n: number, total: number) => `Step ${n} of ${total}`,
    optional: " · optional",
    profileTitle: "What should we call you?",
    profileSub: "A few basics help OneLedger set up your personal financial space.",
    moneyTitle: "How should your money read?",
    moneySub: "You can change these later in Settings.",
    changeZone: "Change time zone",
    intentTitle: "How will you use OneLedger?",
    optionalBadge: "Optional · takes about 2 minutes",
    trackingTitle: "Track your mobile money automatically",
    trackingSub: "See what you send and receive without adding each transaction yourself.",
    androidSteps: ["See what OneLedger reads", "Connect this phone", "Allow notification access"] as readonly string[],
    iosSteps: ["Add the OneLedger shortcut", "Check your shortcut", "Turn on the automation"] as readonly string[],
    accountSub: "Automatic Tracking currently supports MTN MoMo messages in RWF. Add that account now; other accounts can be added later.",
    accountSaved: "Your account is saved. Continue to finish setup.",
    kindOfAccount: "Kind of account",
    moneyInRwf: "Money in RWF.",
    finish: "Finish",
    setUpTracking: "Set up Automatic Tracking",
    continueTracking: "Continue to tracking",
    /** The suggested account names (features/onboarding/service.ts), by provider. */
    accountNames: { mtn_momo: "MTN MoMo (Primary)", airtel_money: "Airtel Money (Primary)", bank: "Bank account", other: "My account" } as Record<string, string>,
  },
  // Goals and preferences when onboarding was skipped (app/(app)/growth-preferences.tsx).
  growthPrefs: {
    skipped: "You skipped these when you joined. Choose any that fit, then save.",
    loadFailed: "Couldn't load your preferences. Check your connection and try again.",
  },
};

const fr: typeof en = {

  partners: {
    previewNotice: "Aperçu de conception · offres fictives, non utilisables",
    sponsoredSee: (brand) => `Sponsorisé. Voir l’offre de ${brand}`,
    viewOffer: "Voir l’offre",
    dismissHome: "Masquer la promotion de l’accueil pendant sept jours",
    sponsored: "Sponsorisé",
    sponsoredExample: "Sponsorisé · exemple",
    guideOpen: "Un guide est ouvert",
    noEligible: "Aucun exemple d’offre ne correspond à votre langue, à vos centres d’intérêt et aux marques masquées",
    notLoaded: "Le contenu essentiel n’est pas encore chargé",
    waiting: "L’aperçu sponsorisé est en attente",
    hiddenNote: (why) => `${why}. Les vrais emplacements restent masqués dans cet état.`,
    offerOf: (n, count) => `Offre ${n} sur ${count}`,
    showOffer: (n, count) => `Afficher l’offre ${n} sur ${count}`,
    closeOffer: "Fermer l’offre",
    close: "Fermer",
    exampleEnds: "Offre d’exemple, fin le",
    validUntil: "Valable jusqu’au",
    disclosure: "Mention sur la promotion financière",
    readFull: "Lire l’offre complète",
    exampleDestination: "Ceci est une destination d’exemple. Aucune visite externe, utilisation, paiement ni partage de données n’a lieu.",
    linkFailed: "Impossible d’ouvrir ce lien. Réessayez dans un instant.",
    website: "Site web",
    getApp: "Obtenir l’appli",
    previewDestination: "Aperçu de la destination du fournisseur",
    visit: (brand) => `Visiter ${brand}`,
    opensHost: (host) => `Ouvre ${host} dans votre navigateur`,
    opens: (host) => `Ouvre ${host}`,
    brandLink: (brand, link) => `${brand}\u00a0: ${link.toLowerCase()}`,
    offerImage: (brand) => `Image de l’offre ${brand}`,
    off: "Le contenu sponsorisé est désactivé.",
    homeOff: "Les promotions de l’accueil sont désactivées. Offres et partenaires reste disponible.",
    homeFirstVisit: "Aucune promotion sur l’accueil pendant les trois premières sessions.",
    homeDailyCap: "Limite quotidienne atteinte\u00a0: plus de promotion sur l’accueil aujourd’hui.",
    homeWeeklyCap: "Limite hebdomadaire atteinte\u00a0: trois affichages sur l’accueil cette semaine.",
    homePaused: (day) => `Promotions de l’accueil suspendues jusqu’au ${day}.`,
    placementOff: (label) => `L’emplacement ${label} est désactivé par la plateforme.`,
    firstVisit: "Aucune promotion pendant les trois premières sessions.",
    dailyCap: "Limite quotidienne atteinte\u00a0: plus de promotion aujourd’hui.",
    weeklyCap: "Limite hebdomadaire atteinte\u00a0: trois affichages cette semaine.",
    placements: { home: "Accueil", "pay-person": "Payer une personne", "pay-merchant": "Payer un commerçant", plan: "Plan", transactions: "Transactions" },
    categories: { Connectivity: "Connectivité", Learning: "Formation", Banking: "Banque" },
    languages: { English: "Anglais", Kinyarwanda: "Kinyarwanda" },
    all: "Toutes",
    offersTitle: "Offres et partenaires",
    noneTitle: "Aucune offre partenaire disponible",
    noneBody: "Les emplacements partenaires ne sont pas activés.",
    offersSub: "Des avantages utiles à découvrir, toujours clairement sponsorisés.",
    preferences: "Préférences",
    searchLabel: "Rechercher des offres",
    searchPlaceholder: "Une marque ou un avantage",
    noMatch: "Aucune offre ne correspond",
    noMatchBody: "Essayez une autre catégorie ou recherche, ou revoyez votre langue et les marques masquées.",
    reviewPreferences: "Revoir les préférences",
    paidNote: "Un emplacement payant n’est ni une recommandation de OneLedger ni une garantie sur le produit. Vos données financières ne servent pas à choisir ces exemples.",
    prefsTitle: "Préférences des offres",
    prefsOff: "Aucune offre sponsorisée n’est disponible pour le moment.",
    prefsSub: "Choisissez ce qui vous est utile.",
    homePromotions: "Promotions sur l’accueil",
    homePromotionsHint: "Masque les cartes de l’accueil, sans retirer la page des offres.",
    interests: "Vos centres d’intérêt",
    interestsHelp: "Facultatif. Sans sélection, les exemples tiennent compte uniquement du pays et de la langue choisis.",
    countryLanguage: "Pays et langue",
    countryLanguageHelp: "Rwanda · contexte pilote choisi, non déduit de vos transactions.",
    hiddenBrands: "Marques masquées",
    noHidden: "Vous n’avez masqué aucune marque.",
    partnerBrand: "Marque partenaire",
    unhide: "Afficher",
    unhideBrand: (brand) => `Afficher à nouveau ${brand}`,
    brandWord: "la marque",
    criteria: "Les soldes, l’historique des transactions, les revenus, les dettes et les difficultés financières ne sont pas des critères publicitaires. Ces préférences d’aperçu restent dans cette session de l’appli.",
    viewOffers: "Voir les offres",
    offer: "Offre",
    atAGlance: "En bref",
    whoFor: "Pour qui",
    exampleOfferEnds: "Fin de l’offre d’exemple",
    availableIn: "Disponible en",
    offerTerms: "Conditions de l’offre",
    tapTerms: "Touchez Conditions de l’offre pour tout lire.",
    whyOffer: "Pourquoi cette offre\u00a0?",
    selectedInterest: (category) => `Vous avez choisi ${category} parmi vos centres d’intérêt.`,
    exampleMatches: "Le pays et la langue choisis correspondent à cet exemple.",
    matches: "Elle correspond à votre pays et à votre langue.",
    notUsed: " Votre solde et vos données financières n’ont pas été utilisés.",
    changePreferences: "Modifier les préférences",
    paidShort: "Un emplacement payant n’est ni une recommandation de OneLedger ni une garantie sur le produit.",
    hideBrand: "Masquer cette marque",
    partnerOffer: "Offre partenaire",
    unavailable: "Cette offre n’est pas disponible",
    unavailableBody: "Elle est peut-être terminée, masquée, ou ne correspond plus à votre contexte.",
    browseOffers: "Parcourir les offres",
    previewUnavailable: "Aperçu indisponible",
    previewDevOnly: "Cet aperçu de conception n’est disponible qu’en développement.",
    previewTitle: "Aperçu des emplacements partenaires",
    previewSub: "Revoyez le concept approuvé dans l’appli mobile.",
    previewHeading: "Une offre utile, après l’essentiel",
    previewBody: "Une bannière fine au-dessus des transactions récentes sur l’accueil, des cartes carrées par deux sous les formulaires de paiement et une barre fine dans Plan. Offres et partenaires s’ouvre depuis Plus. Les écrans de paiement et du registre restent dégagés.",
    previewHome: "Aperçu sur mon accueil",
    browseExamples: "Parcourir les offres d’exemple",
    resetPreview: "Réinitialiser les choix d’aperçu",
    turnOffPreview: "Désactiver l’aperçu des emplacements",
  },

  referrals: {
    title: "Inviter des amis",
    loading: "Chargement des invitations",
    loadFailed: "Impossible de charger les invitations",
    unavailable: "Les invitations ne sont pas disponibles. Veuillez réessayer plus tard.",
    what: "Les invitations",
    codesForNew: "Les codes sont réservés aux personnes qui découvrent OneLedger. Vous pouvez quand même inviter vos propres amis.",
    earned: (days) => `Jours gratuits gagnés\u00a0: ${days}`,
    plainShare: (website) => `J’utilise OneLedger pour suivre mon argent. Jetez un œil\u00a0: ${website}`,
    shareOneLedger: "Partager OneLedger",
    yourInvitation: "Votre invitation",
    house: {
      label: "De OneLedger",
      kicker: "Invitez et gagnez",
      cta: "Commencer à inviter",
      shareKicker: "Invitez vos amis",
      shareBody: "Vous connaissez quelqu’un à qui OneLedger serait utile ? Envoyez-lui votre invitation.",
      shareCta: "Inviter un ami",
      body: (o) => {
        const plan = rewardPlanLabel(o.plan);
        const who = o.maxRewards === 1 ? "Votre premier ami qui se lance" : "Chaque ami qui se lance";
        const body = o.friendDays && o.referrerDays
          ? `${who} vous rapporte ${frDays(o.referrerDays)} gratuits de ${plan}. Chaque ami invité reçoit ${frDays(o.friendDays)}.`
          : o.referrerDays ? `${who} vous rapporte ${frDays(o.referrerDays)} gratuits de ${plan}.` : `Vos amis reçoivent ${frDays(o.friendDays)} gratuits de ${plan} une fois lancés.`;
        return o.creditsPerFriend ? `${body} ${frCredits(o)}` : body;
      },
      giveaway: "Cadeau",
      ends: (date) => ` · jusqu’au ${date}`,
      forYouFirst: "offerts pour vous, pour votre premier ami",
      forYouEach: "offerts pour vous, pour chaque ami",
      forFriend: "offerts pour votre ami",
      creditsAfter: "pour vous, pour chaque ami suivant",
      creditsEach: "pour vous, pour chaque ami",
      credits: (n) => `+${n}\u00a0${n === 1 ? "crédit" : "crédits"}`,
      bonus: (friends) => `bonus à ${friends}\u00a0amis`,
      a11y: (o, bonus, ends) => {
        const plan = rewardPlanLabel(o.plan);
        return `Cadeau. ${fr.referrals.offerTitle(o)}.${o.referrerDays ? ` Vous recevez ${frDays(o.referrerDays)} de ${plan} ${o.maxRewards === 1 ? "pour votre premier ami" : "par ami"}.` : ""}${o.friendDays ? ` Votre ami reçoit ${frDays(o.friendDays)} de ${plan}.` : ""}${o.creditsPerFriend ? ` ${frCredits(o)}` : ""}${bonus ? ` Bonus\u00a0: ${frDays(bonus.days)} de plus à ${bonus.friends}\u00a0amis.` : ""}${ends ? ` Jusqu’au ${ends}.` : ""}`;
      },
    },
    noOffer: "Aucune offre en cours pour le moment, mais vous pouvez quand même parler de OneLedger autour de vous.",
    yourCodeLabel: (spelled) => `Votre code\u00a0: ${spelled}`,
    yourCode: "Votre code",
    shareInvitation: "Partager l’invitation",
    hideQr: "Masquer le QR code",
    showQr: "Afficher un QR code",
    qrLabel: "QR code de votre invitation OneLedger",
    qrCaption: "Votre ami pointe l’appareil photo de son téléphone ici pour ouvrir votre invitation.",
    shareFailed: "Le partage n’est pas disponible pour le moment. Appuyez longuement sur votre code pour le copier.",
    youAndThem: (mine, plan, theirs) => `Vous recevez ${mine} de ${plan} et votre ami ${theirs}.`,
    youGet: (days, plan) => `Vous recevez ${days} de ${plan}.`,
    theyGet: (days, plan) => `Votre ami reçoit ${days} de ${plan}.`,
    shareCode: "Partagez votre code",
    shareCodeDetail: "Envoyez-le à quelqu’un qui découvre OneLedger.",
    theyJoin: "Votre ami s’inscrit et l’utilise",
    theyJoinDetail: (qualify) => `Votre ami ajoute votre code, puis doit ${qualify}.`,
    daysAdded: "Les jours gratuits sont ajoutés",
    daysAndCredits: "Les jours et les crédits sont ajoutés",
    daysAddedDetail: (reward) => `${reward} Rien à réclamer.`,
    stepReward: (o) => {
      const plan = rewardPlanLabel(o.plan);
      const first = o.maxRewards === 1 ? " pour votre premier ami" : "";
      const after = o.creditsPerFriend ? ` ${frCredits(o)} Utilisez-les pour des relevés, des rapports et plus encore une fois l’allocation mensuelle de votre formule épuisée.` : "";
      return o.referrerDays && o.friendDays ? `Vous recevez ${frDays(o.referrerDays)} de ${plan}${first}, et chaque ami reçoit ${frDays(o.friendDays)}.${after}`
        : o.referrerDays ? `Vous recevez ${frDays(o.referrerDays)} de ${plan}${first}.${after}` : `Votre ami reçoit ${frDays(o.friendDays)} de ${plan}.${after}`;
    },
    creditsLine: (o) => (o.creditsPerFriend ? frCredits(o) : null),
    creditsToUse: (n) => `${n}\u00a0${n === 1 ? "crédit" : "crédits"} à utiliser`,
    creditsNext: (date) => `Pour des relevés, des rapports et plus encore. Les prochains expirent le ${date}.`,
    creditsEarned: (n) => `Vous avez gagné ${n}\u00a0${n === 1 ? "crédit" : "crédits"} grâce à vos amis.`,
    howItWorks: "Comment ça marche",
    yourFriends: "Vos amis",
    joined: "Inscrits",
    gettingStarted: "En route",
    counted: "Comptés",
    statLabel: (label, n) => `${label}\u00a0: ${n}`,
    bonus: (days, friends) => `Bonus\u00a0: ${days} de plus à ${friends}\u00a0amis`,
    neverTell: "Nous ne vous disons jamais qui s’est inscrit ni ce qu’il fait de son argent.",
    of: (shown, total) => `${shown} sur ${total}`,
    meterLabel: (label, shown, total) => `${label}, ${shown} sur ${total}`,
    transactionsRecorded: "Transactions enregistrées",
    daysUsed: "Jours d’utilisation",
    until: (date) => `Vous avez jusqu’au ${date}.`,
    invited: "Quelqu’un vous a invité\u00a0?",
    enterToEarn: (days, plan) => `Saisissez son code pour gagner ${days} de ${plan}.`,
    enterToThank: "Saisissez son code pour que nous sachions qui remercier.",
    whoInvited: "Qui vous a invité",
    codeHelp: "Son code, ou collez le lien entier.",
    useCode: "Utiliser le code",
    rules: "Le règlement",
    problems: {
      unrecognised: "Ce n’est pas un code OneLedger. Les codes comptent 8 lettres et chiffres.",
      refused: "Ce code ne peut pas être utilisé. Il vient peut-être d’une ancienne offre, ou votre compte n’est plus assez récent.",
      offline: "Impossible de vérifier ce code. Vérifiez votre connexion et réessayez.",
    },
    hintWaiting: "Vos jours gratuits vous attendent. Voyez ce qu’il reste à faire.",
    hintAddCode: "Invité par un ami\u00a0? Ajoutez son code.",
    planLabel: (plan) => rewardPlanLabel(plan),
    daysOf: (n) => frDays(n),
    // Credits campaigns are worded in both languages by web/shared/referrals.ts.
    offerBlurb: (o) => (o.credits ? offerBlurb(o, "fr") : "Quand un ami se lance, les jours gratuits vous sont ajoutés."),
    creditSteps: (o) => creditSteps(o, "fr"),
    offerTitle: (o) => {
      if (o.headline || o.credits) return offerTitle(o, "fr");
      if (o.referrerDays && o.friendDays) {
        return o.referrerDays === o.friendDays ? `Recevez ${frDays(o.referrerDays)} gratuits, votre ami aussi` : `Recevez ${frDays(o.referrerDays)} gratuits, et votre ami ${frDays(o.friendDays)} gratuits`;
      }
      return o.referrerDays ? `Recevez ${frDays(o.referrerDays)} gratuits${o.maxRewards === 1 ? "" : " par ami"}` : `Vos amis reçoivent ${frDays(o.friendDays)} gratuits`;
    },
    qualifyText: (o) => frQualify(o),
    offerRules: (o, formatDate) => {
      if (o.credits) return offerRules(o, formatDate, "fr");
      const plan = rewardPlanLabel(o.plan);
      return [
        `Votre ami doit découvrir OneLedger et ajouter votre code dans les ${frDays(o.claimWindowDays)} qui suivent la confirmation de son e-mail.`,
        `Il compte dès qu’il a pu ${frQualify(o)}.${o.reviewed ? " OneLedger vérifie ensuite chaque invitation." : ""}`,
        `Les jours gratuits sont des jours ${plan} pour l’Espace personnel. Ils démarrent d’eux-mêmes, les uns après les autres, et ne peuvent pas être échangés contre de l’argent.`,
        `Si vous avez déjà ${plan} ou une formule supérieure, vos jours sont mis de côté et démarrent à la fin de cette formule. Ils ne modifient ni ne résilient aucun abonnement.`,
        o.creditsPerFriend
          ? `${o.referrerDays ? `Vous gagnez des jours gratuits pour ${o.maxRewards === 1 ? "votre premier ami" : `vos ${o.maxRewards}\u00a0premiers amis`}. Ensuite, chaque` : "Chaque"} ami qui compte vous rapporte ${o.creditsPerFriend}\u00a0${o.creditsPerFriend === 1 ? "crédit" : "crédits"}. Ils servent une fois l’allocation mensuelle de votre formule épuisée, durent ${o.creditValidMonths}\u00a0mois et ne peuvent pas être échangés contre de l’argent.`
          : `${o.maxRewards === 1 ? "Vous pouvez gagner pour un seul ami" : `Vous pouvez gagner pour ${o.maxRewards}\u00a0amis au plus`} dans cette campagne.`,
        "OneLedger peut retenir ou reprendre les jours ou crédits gagnés avec de faux comptes ou des doublons.",
        ...(o.endsAt ? [`L’offre se termine le ${formatDate(o.endsAt)}. Les amis inscrits avant cette date comptent toujours.`] : []),
      ];
    },
    shareMessage: (s) => {
      if (s.offer?.credits) return shareMessage(s, "fr");
      return `${frShareText(s)}${s.url ? ` ${s.url}` : ""}`;
    },
    shareText: (s) => frShareText(s),
    rewardTitle: (r) => {
      const what = `${frDays(r.days)} de ${rewardPlanLabel(r.plan)}`;
      return r.kind === "friend" ? `${what} pour votre inscription` : r.kind === "milestone" ? `${what}, bonus pour ${r.friends}\u00a0amis` : `${what} pour un ami`;
    },
    rewardState: (r, formatDate) => {
      switch (r.status) {
        case "running": return `En cours jusqu’au ${formatDate(r.endsAt!)}`;
        case "scheduled": return `Commence le ${formatDate(r.startsAt!)}`;
        case "saved": return "Mis de côté jusqu’à la fin de votre formule actuelle";
        case "used": return `Utilisé, terminé le ${formatDate(r.endsAt!)}`;
        case "revoked": return "Repris après une vérification";
      }
    },
    invitationText: (i) => {
      const gift = i.rewards && i.plan ? `${frDays(i.days)} de ${rewardPlanLabel(i.plan)}` : null;
      switch (i.status) {
        case "attributed": return gift
          ? { title: `${gift} vous attendent`, detail: "Continuez à enregistrer votre argent. Vos jours gratuits démarrent dès que les deux barres sont pleines." }
          : { title: "Votre invitation est enregistrée", detail: "Remerciez l’ami qui vous a invité." };
        case "review": return { title: "Presque fini", detail: "Vous avez fait votre part. OneLedger vérifie l’invitation." };
        case "qualified": return { title: "Votre invitation a compté", detail: gift ? `Vous avez gagné ${gift}.` : "Remerciez l’ami qui vous a invité." };
        case "expired": return { title: "Cette invitation a expiré", detail: "Le délai pour l’utiliser est passé. Rien ne change dans votre compte." };
        default: return { title: "Cette invitation n’a pas compté", detail: "Si vous pensez qu’il s’agit d’une erreur, contactez l’assistance." };
      }
    },
  },

  growth: {
    nextSteps: "Vos prochaines étapes",
    reviewGoals: "Revoir mes objectifs et préférences",
    tasks: {
      "Add your first wallet": "Ajoutez votre premier portefeuille",
      "Start with your MTN MoMo wallet.": "Commencez par votre portefeuille MTN MoMo.",
      "Start with a bank wallet.": "Commencez par un portefeuille bancaire.",
      "Choose an account you use. Add only a balance you know.": "Choisissez un compte que vous utilisez. N’ajoutez qu’un solde que vous connaissez.",
      "Record your first transaction": "Enregistrez votre première transaction",
      "Record real income or spending to start your financial picture.": "Enregistrez un vrai revenu ou une vraie dépense pour commencer à voir vos finances.",
      "Make your first budget": "Créez votre premier budget",
      "Set an amount that works for you.": "Fixez un montant qui vous convient.",
      "Set a savings goal": "Fixez un objectif d’épargne",
      "Choose a goal and your own target.": "Choisissez un objectif et votre propre montant.",
    },
    prefsTitle: "Vos objectifs et préférences",
    prefsSub: "Ces choix guident nos suggestions. Ils ne créent jamais de compte, ne déplacent pas d’argent et ne modifient pas votre abonnement.",
    prefsLoading: "Chargement de vos préférences…",
    prefsNone: "Vous n’avez pas encore de préférences d’accueil enregistrées.",
    shareUsage: "Partager l’usage du produit pour améliorer l’accueil",
    turningOff: "Facultatif. Le désactiver supprime les événements d’accueil collectés et arrête toute collecte future.",
    savePrefs: "Enregistrer les préférences",
    saved: "Vos préférences sont enregistrées. Votre abonnement n’a pas changé.",
    saveFailed: "Impossible d’enregistrer vos préférences. Réessayez.",
    stepTitles: {
      welcome: "Voici votre compagnon financier.",
      value: "Ce que OneLedger vous aide à faire",
      intent: "Qu’est-ce qui vous amène sur OneLedger\u00a0?",
      challenges: "Qu’est-ce qui est le plus difficile à gérer dans votre argent\u00a0?",
      goals: "Que souhaitez-vous accomplir\u00a0?",
      habits: "Comment gérez-vous votre argent aujourd’hui\u00a0?",
      providers: "Quels comptes utilisez-vous\u00a0?",
      preview: "Votre OneLedger, en un coup d’œil",
      summary: "Le récapitulatif de votre configuration",
      account: "Créez votre compte",
      verify: "Confirmez votre e-mail",
      preferences: "Votre langue, votre devise et votre fuseau horaire",
    },
    options: {
      personal_finances: "Gérer mes finances personnelles",
      understand_spending: "Comprendre mes dépenses",
      household: "Gérer les finances du foyer",
      business: "Organiser les finances de l’entreprise",
      multiple_wallets: "Gérer plusieurs portefeuilles",
      build_habits: "Prendre de meilleures habitudes",
      where_money_goes: "Savoir où part l’argent",
      momo_tracking: "Suivre les transactions mobile money",
      multiple_accounts: "Gérer plusieurs comptes",
      stay_in_budget: "Respecter un budget",
      save_consistently: "Épargner régulièrement",
      recurring_expenses: "Penser aux dépenses récurrentes",
      separate_business: "Séparer l’argent perso et pro",
      shared_finances: "Gérer des finances partagées",
      spend_intentionally: "Dépenser de façon plus réfléchie",
      save_more: "Épargner plus régulièrement",
      understand_patterns: "Comprendre mes habitudes financières",
      organise_accounts: "Organiser mes comptes",
      household_expenses: "Gérer les dépenses du foyer",
      prepare_future: "Anticiper les dépenses à venir",
      business_organisation: "Mieux organiser l’entreprise",
      momo_messages: "Les messages mobile money",
      bank_app: "Les applis bancaires",
      notes_spreadsheet: "Des notes ou des tableurs",
      other_app: "Une autre appli de finances",
      manual_records: "Des relevés à la main",
      no_tracking: "Je ne fais pas de suivi régulier",
      mtn_momo: "MTN MoMo",
      airtel_money: "Airtel Money",
      bank: "Compte bancaire",
      cash: "Espèces",
      other: "Autre chose",
    },
    previewPoints: {
      "Record and search everyday transactions": "Enregistrer et retrouver les transactions du quotidien",
      "Organise your wallets in one place": "Réunir vos portefeuilles au même endroit",
      "Set budgets and savings goals": "Fixer des budgets et des objectifs d’épargne",
      "See where your money goes, by category": "Voir où part votre argent, par catégorie",
      "Daily summaries and spending analysis": "Résumés quotidiens et analyse des dépenses",
      "Search and filter your history": "Rechercher et filtrer votre historique",
      "Share goals and selected accounts in a Shared Space": "Partager des objectifs et certains comptes dans un Espace partagé",
      "Budget together with people you trust": "Faire un budget avec des personnes de confiance",
      "Keep your own accounts private": "Garder vos propres comptes privés",
      "See money in, money out and balances for your business": "Voir les entrées, les sorties et les soldes de votre entreprise",
      "Organise business transactions by category": "Classer les transactions de l’entreprise par catégorie",
      "Work with up to 3 people, including you": "Travailler à 3\u00a0personnes maximum, vous compris",
      "See every wallet side by side": "Voir tous vos portefeuilles côte à côte",
      "Understand activity across wallets together": "Comprendre l’activité de tous vos portefeuilles ensemble",
      "Capture supported mobile money transactions": "Capter les transactions mobile money prises en charge",
      "Budgets and savings goals you set yourself": "Des budgets et objectifs d’épargne que vous fixez vous-même",
      "Recurring transaction tracking": "Le suivi des transactions récurrentes",
      "Gentle summaries to keep you on track": "Des résumés simples pour garder le cap",
    },
    helpImprove: "Aider à améliorer l’accueil en partageant l’usage du produit",
    offByDefault: "Facultatif et désactivé par défaut. Aucune donnée financière ni aucun identifiant n’est collecté. Modifiable plus tard dans Réglages.",
    chooseAny: "Choisissez tout ce qui s’applique. Vous pouvez passer cette étape.",
    illustration: "Une illustration de ce que propose OneLedger. Aucune de vos données n’est utilisée.",
    youSaid: "Vous avez dit",
    suggested: "Formule suggérée",
    wouldSuggest: (plan, reason) => `D’après vos réponses, nous suggérerions ${plan}\u00a0: ${reason}`,
    useBack: "Utilisez Retour pour modifier vos objectifs et vos choix de compte.",
    noRecords: "Facultatif. Aucune donnée financière, aucun montant ni aucun identifiant n’est inclus.",
    plan: "Formule",
    billingInterval: "Fréquence de facturation",
    nothingStarted: "Rien n’est facturé ici et aucune formule n’est lancée.",
    createAccount: "Créer mon compte",
  },

  welcome: {
    pages: [
      { title: "Tout votre argent, un registre clair", text: "Voyez vos soldes et chaque transaction au même endroit." },
      { title: "Moins de saisie pour MoMo", text: "Connectez votre téléphone, et les messages pris en charge s’ajoutent sans saisie." },
      { title: "Sachez où vous en êtes", text: "Fixez un budget et suivez où en est votre mois." },
    ],
    groceries: "Courses",
    received: "Reçu",
    momoMessage: "Message MoMo",
    inLedger: "Dans votre registre",
    monthlyBudget: "Budget mensuel",
    used: "67\u00a0% utilisé",
    left: "Reste 106\u00a0000\u00a0RWF",
    page: (n, total) => `Page ${n} sur ${total}`,
    next: "Suivant",
    createAccount: "Créer un compte",
    haveAccount: "J’ai déjà un compte",
  },

  plain: {
    signUpTitle: "Créez votre compte",
    signUpSub: "C’est rapide. Nous vous enverrons un code par e-mail pour confirmer votre adresse.",
    notConnected: "Non connecté",
    createFailed: "Impossible de créer votre compte",
    createAccount: "Créer un compte",
    alreadyHave: "Vous avez déjà un compte\u00a0?",
    signIn: "Se connecter",
    checkEmail: "Consultez vos e-mails",
    verifyContinue: "Vérifier et continuer",
    openedLink: "Vous avez plutôt ouvert le lien de l’e-mail\u00a0?",
    signOut: "Se déconnecter",
    loading: "Chargement",
    stepOf: (n, total) => `Étape ${n} sur ${total}`,
    optional: " · facultatif",
    profileTitle: "Comment devons-nous vous appeler\u00a0?",
    profileSub: "Quelques informations de base aident OneLedger à préparer votre espace financier personnel.",
    moneyTitle: "Comment afficher votre argent\u00a0?",
    moneySub: "Vous pourrez modifier cela plus tard dans Réglages.",
    changeZone: "Changer de fuseau horaire",
    intentTitle: "Comment utiliserez-vous OneLedger\u00a0?",
    optionalBadge: "Facultatif · environ 2\u00a0minutes",
    trackingTitle: "Suivez votre mobile money automatiquement",
    trackingSub: "Voyez ce que vous envoyez et recevez sans saisir chaque transaction vous-même.",
    androidSteps: ["Voir ce que OneLedger lit", "Connecter ce téléphone", "Autoriser l’accès aux notifications"],
    iosSteps: ["Ajouter le raccourci OneLedger", "Vérifier votre raccourci", "Activer l’automatisation"],
    accountSub: "Le suivi automatique prend en charge pour l’instant les messages MTN MoMo en RWF. Ajoutez ce compte maintenant\u00a0; les autres pourront suivre.",
    accountSaved: "Votre compte est enregistré. Continuez pour terminer la configuration.",
    kindOfAccount: "Type de compte",
    moneyInRwf: "Argent en RWF.",
    finish: "Terminer",
    setUpTracking: "Configurer le suivi automatique",
    continueTracking: "Continuer vers le suivi",
    accountNames: { mtn_momo: "MTN MoMo (principal)", airtel_money: "Airtel Money (principal)", bank: "Compte bancaire", other: "Mon compte" },
  },
  growthPrefs: {
    skipped: "Vous les avez passées à l’inscription. Choisissez celles qui vous conviennent, puis enregistrez.",
    loadFailed: "Impossible de charger vos préférences. Vérifiez votre connexion et réessayez.",
  },
};

/** "1 jour", "14 jours": 0 and 1 are singular in French. */
function frDays(n: number): string { return `${n}\u00a0${n <= 1 ? "jour" : "jours"}`; }
/** "Chaque ami après le premier vous rapporte 5 crédits." */
function frCredits(o: Pick<ReferralOffer, "referrerDays" | "maxRewards" | "creditsPerFriend">): string {
  const n = `${o.creditsPerFriend}\u00a0${o.creditsPerFriend === 1 ? "crédit" : "crédits"}`;
  return o.referrerDays && o.maxRewards
    ? `Chaque ami après ${o.maxRewards === 1 ? "le premier" : `les ${o.maxRewards}\u00a0premiers`} vous rapporte ${n}.`
    : `Chaque ami vous rapporte ${n}.`;
}
/** The invitation without its link. */
function frShareText(s: Pick<ReferralSummary, "offer" | "code">): string {
  const gift = s.offer?.friendDays ? ` Vous recevez ${frDays(s.offer.friendDays)} de ${rewardPlanLabel(s.offer.plan)} gratuits une fois bien lancé.` : "";
  const code = s.code?.length === 8 ? ` Mon code\u00a0: ${s.code}.` : "";
  return `J’utilise OneLedger pour suivre mon argent. Rejoignez-moi.${gift}${code}`;
}
function frQualify(o: Pick<ReferralOffer, "qualifyTransactions" | "qualifyActiveDays" | "qualifyWithinDays">): string {
  const spread = o.qualifyActiveDays > 1 ? ` sur ${o.qualifyActiveDays}\u00a0jours différents` : "";
  return `enregistrer ${o.qualifyTransactions}\u00a0${o.qualifyTransactions <= 1 ? "transaction" : "transactions"}${spread} dans les ${frDays(o.qualifyWithinDays)} suivant l’inscription`;
}

const growth = { en, fr };
export default growth;
