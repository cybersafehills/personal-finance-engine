// Words for recurring payments (the Recurring page, its form, the Plan tab card). English is
// the source; French must have the same shape, or tsc fails. Schedule and due-date wording is
// built here rather than taken from web/shared/recurrence, which stays English for the web.
type Dir = "out" | "in";

const enOrdinal = (d: number) => {
  const tens = d % 100;
  if (tens >= 11 && tens <= 13) return `${d}th`;
  return `${d}${({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[d % 10] ?? "th"}`;
};

const en = {
  title: "Recurring payments",
  subtitle: "OneLedger reminds you when they're due. It never pays for you.",
  unavailable: "Recurring payments aren't available in this Space yet.",
  loading: "Loading…",
  tryAgain: "Try again",
  somethingWrong: "Something went wrong. Try again.",
  sections: { comingUp: "Coming up", paused: "Paused", ended: "Ended" },
  add: "Add",
  addOne: "Add a recurring payment",
  loadFailed: "Couldn't load your recurring payments. Check your connection and try again.",
  emptyTitle: "Nothing recurring yet",
  emptyBody: "Add rent, school fees, a subscription or your salary. You'll see what's due next, and it goes into your plans.",
  deleteTitle: (name: string) => `Delete ${name}?`,
  deleteBody: "It stops reminding you. Payments already made are not affected.",
  cancel: "Cancel",
  delete: "Delete",
  amountHidden: "Amount hidden",
  pausedNoReminders: "Paused: no reminders",
  ended: "Ended",
  wasntIt: "That wasn't it",
  wasntItHint: (name: string) => `Makes the ${name} due date it settled due again`,
  payNow: "Pay now",
  payNowHint: "Prepares the payment for you to send. Come back and tap Paid once it's gone.",
  paid: "Paid",
  received: "Received",
  settleHint: (date: string) => `Marks the one due ${date} as done and moves to the next date`,
  skip: "Skip this one",
  edit: "Edit",
  pause: "Pause",
  resume: "Resume",

  about: (money: string) => `About ${money}`,
  /** "About RWF 160,000 a month going out · RWF 400,000 coming in". */
  monthly: (out: string | null, incoming: string | null) =>
    `About ${[out ? `${out} going out` : null, incoming ? `${incoming} coming in` : null].filter(Boolean).join(" · ")} a month`,
  matched: (date: string, direction: Dir) => direction === "in"
    ? `Marked received for ${date}: a matching payment came in.`
    : `Marked paid for ${date}: a matching payment went out.`,

  due: {
    late: (days: number) => (days === 1 ? "1 day late" : `${days} days late`),
    today: (direction: Dir): string => (direction === "in" ? "Expected today" : "Due today"),
    tomorrow: (direction: Dir): string => (direction === "in" ? "Expected tomorrow" : "Due tomorrow"),
    inDays: (days: number, direction: Dir) => `${direction === "in" ? "Expected" : "Due"} in ${days} days`,
    on: (date: string, direction: Dir) => `${direction === "in" ? "Expected" : "Due"} ${date}`,
  },
  schedule: {
    weekdays: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
    weekly: (n: number, weekday: string) => (n === 1 ? `Every week on ${weekday}` : `Every ${n} weeks on ${weekday}`),
    /** day 29–30: "on the 30th (or the last day)"; 31: "on the last day". */
    monthly: (n: number, day: number) => {
      const on = day >= 29 ? (day === 31 ? "on the last day" : `on the ${enOrdinal(day)} (or the last day)`) : `on the ${enOrdinal(day)}`;
      return n === 1 ? `Every month ${on}` : `Every ${n} months ${on}`;
    },
    yearly: (n: number, date: string) => (n === 1 ? `Every year on ${date}` : `Every ${n} years on ${date}`),
    /** A schedule set on the web that the phone has no preset for. */
    custom: (n: number, cadence: "weekly" | "monthly" | "yearly") =>
      `Every ${n} ${({ weekly: "weeks", monthly: "months", yearly: "years" })[cadence]}`,
  },

  plan: {
    heading: "Recurring",
    all: "All recurring →",
    allLabel: "All recurring payments",
    loadFailed: "Couldn’t load your recurring payments.",
    retry: "Retry recurring",
    empty: "Rent, fees or salary that come round again? Add them and see what’s due next.",
    more: (n: number) => `${n} more in All recurring`,
  },

  form: {
    addTitle: "Add a recurring payment",
    editTitle: "Edit recurring payment",
    loadFailed: "Couldn't load this. Check your connection and try again.",
    gone: "That recurring payment isn't in this Space any more.",
    filledIn: "Filled in from the transaction. Check the amount and the date.",
    direction: "Money going out or coming in",
    moneyOut: "Money out",
    moneyIn: "Money in",
    name: "Name",
    namePlaceholderIn: "Salary",
    namePlaceholderOut: "Rent, school fees, CANAL+…",
    wallet: "Wallet",
    noWallet: "No particular wallet",
    amount: (currency: string) => `Amount (${currency})`,
    amountPlaceholder: "150,000",
    varies: "The amount changes a little each time",
    howOften: "How often",
    countedFrom: "Counted from (YYYY-MM-DD)",
    firstDate: "First date (YYYY-MM-DD)",
    monthEndHelp: "A payment on the 29th, 30th or 31st falls on the last day of shorter months.",
    endsOn: "Ends on (optional, YYYY-MM-DD)",
    endsOnPlaceholder: "Leave empty if it keeps going",
    remindMe: "Remind me",
    note: "Note (optional)",
    next: (dates: string) => `Next: ${dates}`,
    save: "Save",
    saveChanges: "Save changes",
    signInAgain: "Sign in again to save.",
    saveFailed: "Couldn't save it. Try again.",
    howOftenOptions: {
      week: "Every week",
      "2weeks": "Every 2 weeks",
      month: "Every month",
      "3months": "Every 3 months",
      year: "Every year",
    },
    remindOptions: {
      "0": "On the day",
      "1": "1 day before",
      "2": "2 days before",
      "3": "3 days before",
      "7": "A week before",
      none: "Don't remind me",
    },
  },

  errors: {
    nameRequired: "Give it a name, like Rent or School fees.",
    nameTooLong: "Keep the name to 80 characters.",
    currency: "Pick a wallet with a currency OneLedger supports.",
    amount: "Enter the amount as a number, like 150,000.",
    wholeAmount: (currency: string) => `${currency} amounts are whole numbers, like 150,000.`,
    amountTooLarge: "That amount is too large.",
    howOften: "Choose how often it comes round.",
    firstDate: "Enter the date as YYYY-MM-DD, like 2027-01-05.",
    endDate: "Enter the end date as YYYY-MM-DD, or leave it empty.",
    endBeforeFirst: "The end date can't be before the first date.",
    endPassed: "That end date has already passed.",
    noteTooLong: "Keep the note to 500 characters.",
    notConnected: "This build isn't connected to OneLedger yet.",
    loadList: "Couldn't load your recurring payments.",
    loadOne: "Couldn't load this recurring payment.",
    create: "Couldn't save it. Check your connection and try again.",
    endBeforeNext: "That end date is before the next one is due. Choose a later end date, or none.",
    update: "Couldn't save your changes. Check your connection and try again.",
    pause: "Couldn't pause it. Check your connection and try again.",
    resumeEnded: "Its end date has passed. Edit the end date to start it again.",
    resume: "Couldn't resume it. Check your connection and try again.",
    delete: "Couldn't delete it. Check your connection and try again.",
    settle: "Couldn't update it. Check your connection and try again.",
    undo: "Couldn't undo that. Check your connection and try again.",
  },
};

const fr: typeof en = {
  title: "Paiements récurrents",
  subtitle: "OneLedger vous rappelle leurs échéances. Il ne paie jamais à votre place.",
  unavailable: "Les paiements récurrents ne sont pas encore disponibles dans cet Espace.",
  loading: "Chargement…",
  tryAgain: "Réessayer",
  somethingWrong: "Un problème est survenu. Réessayez.",
  sections: { comingUp: "À venir", paused: "En pause", ended: "Terminés" },
  add: "Ajouter",
  addOne: "Ajouter un paiement récurrent",
  loadFailed: "Impossible de charger vos paiements récurrents. Vérifiez votre connexion et réessayez.",
  emptyTitle: "Aucun paiement récurrent pour l’instant",
  emptyBody: "Ajoutez votre loyer, des frais de scolarité, un abonnement ou votre salaire. Vous verrez la prochaine échéance, et ils entrent dans vos prévisions.",
  deleteTitle: (name) => `Supprimer ${name} ?`,
  deleteBody: "Vous ne recevrez plus de rappels. Les paiements déjà faits ne changent pas.",
  cancel: "Annuler",
  delete: "Supprimer",
  amountHidden: "Montant masqué",
  pausedNoReminders: "En pause : aucun rappel",
  ended: "Terminé",
  wasntIt: "Ce n’était pas ça",
  wasntItHint: (name) => `Remet en attente l’échéance de ${name} qu’il avait réglée`,
  payNow: "Payer maintenant",
  payNowHint: "Prépare le paiement pour que vous l’envoyiez. Revenez ensuite appuyer sur Payé.",
  paid: "Payé",
  received: "Reçu",
  settleHint: (date) => `Marque l’échéance du ${date} comme faite et passe à la suivante`,
  skip: "Sauter celle-ci",
  edit: "Modifier",
  pause: "Mettre en pause",
  resume: "Reprendre",

  about: (money) => `Environ ${money}`,
  monthly: (out, incoming) =>
    `Environ ${[out ? `${out} de sorties` : null, incoming ? `${incoming} d’entrées` : null].filter(Boolean).join(" · ")} par mois`,
  matched: (date, direction) => direction === "in"
    ? `Marqué reçu pour le ${date} : un paiement correspondant est arrivé.`
    : `Marqué payé pour le ${date} : un paiement correspondant est parti.`,

  due: {
    late: (days) => (days === 1 ? "1 jour de retard" : `${days} jours de retard`),
    today: (direction) => (direction === "in" ? "Attendu aujourd’hui" : "Dû aujourd’hui"),
    tomorrow: (direction) => (direction === "in" ? "Attendu demain" : "Dû demain"),
    inDays: (days, direction) => `${direction === "in" ? "Attendu" : "Dû"} dans ${days} jours`,
    on: (date, direction) => `${direction === "in" ? "Attendu" : "Dû"} le ${date}`,
  },
  schedule: {
    weekdays: ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"],
    weekly: (n, weekday) => (n === 1 ? `Chaque semaine le ${weekday}` : `Toutes les ${n} semaines le ${weekday}`),
    monthly: (n, day) => {
      const d = day === 1 ? "1er" : String(day);
      const on = day >= 29 ? (day === 31 ? "le dernier jour" : `le ${d} (ou le dernier jour)`) : `le ${d}`;
      return n === 1 ? `Chaque mois ${on}` : `Tous les ${n} mois ${on}`;
    },
    yearly: (n, date) => (n === 1 ? `Chaque année le ${date}` : `Tous les ${n} ans le ${date}`),
    custom: (n, cadence) => `Tous les ${n} ${({ weekly: "semaines", monthly: "mois", yearly: "ans" })[cadence]}`,
  },

  plan: {
    heading: "Récurrents",
    all: "Tous les récurrents →",
    allLabel: "Tous les paiements récurrents",
    loadFailed: "Impossible de charger vos paiements récurrents.",
    retry: "Recharger les récurrents",
    empty: "Un loyer, des frais ou un salaire qui reviennent ? Ajoutez-les pour voir la prochaine échéance.",
    more: (n) => `${n} de plus dans Tous les récurrents`,
  },

  form: {
    addTitle: "Ajouter un paiement récurrent",
    editTitle: "Modifier le paiement récurrent",
    loadFailed: "Impossible de charger cette page. Vérifiez votre connexion et réessayez.",
    gone: "Ce paiement récurrent n’est plus dans cet Espace.",
    filledIn: "Rempli à partir de la transaction. Vérifiez le montant et la date.",
    direction: "Argent qui sort ou qui entre",
    moneyOut: "Sortie",
    moneyIn: "Entrée",
    name: "Nom",
    namePlaceholderIn: "Salaire",
    namePlaceholderOut: "Loyer, frais de scolarité, CANAL+…",
    wallet: "Portefeuille",
    noWallet: "Aucun portefeuille en particulier",
    amount: (currency) => `Montant (${currency})`,
    amountPlaceholder: "150 000",
    varies: "Le montant change un peu à chaque fois",
    howOften: "Fréquence",
    countedFrom: "Compté à partir du (AAAA-MM-JJ)",
    firstDate: "Première date (AAAA-MM-JJ)",
    monthEndHelp: "Un paiement le 29, le 30 ou le 31 tombe le dernier jour des mois plus courts.",
    endsOn: "Se termine le (facultatif, AAAA-MM-JJ)",
    endsOnPlaceholder: "Laissez vide s’il continue",
    remindMe: "Me le rappeler",
    note: "Note (facultatif)",
    next: (dates) => `Prochaines : ${dates}`,
    save: "Enregistrer",
    saveChanges: "Enregistrer les modifications",
    signInAgain: "Reconnectez-vous pour enregistrer.",
    saveFailed: "Impossible de l’enregistrer. Réessayez.",
    howOftenOptions: {
      week: "Chaque semaine",
      "2weeks": "Toutes les 2 semaines",
      month: "Chaque mois",
      "3months": "Tous les 3 mois",
      year: "Chaque année",
    },
    remindOptions: {
      "0": "Le jour même",
      "1": "1 jour avant",
      "2": "2 jours avant",
      "3": "3 jours avant",
      "7": "Une semaine avant",
      none: "Ne pas me le rappeler",
    },
  },

  errors: {
    nameRequired: "Donnez-lui un nom, comme Loyer ou Frais de scolarité.",
    nameTooLong: "Le nom doit faire 80 caractères au plus.",
    currency: "Choisissez un portefeuille dans une devise que OneLedger prend en charge.",
    amount: "Saisissez le montant en chiffres, comme 150 000.",
    wholeAmount: (currency) => `Les montants en ${currency} sont des nombres entiers, comme 150 000.`,
    amountTooLarge: "Ce montant est trop élevé.",
    howOften: "Choisissez la fréquence.",
    firstDate: "Saisissez la date au format AAAA-MM-JJ, comme 2027-01-05.",
    endDate: "Saisissez la date de fin au format AAAA-MM-JJ, ou laissez vide.",
    endBeforeFirst: "La date de fin ne peut pas précéder la première date.",
    endPassed: "Cette date de fin est déjà passée.",
    noteTooLong: "La note doit faire 500 caractères au plus.",
    notConnected: "Cette version n’est pas encore connectée à OneLedger.",
    loadList: "Impossible de charger vos paiements récurrents.",
    loadOne: "Impossible de charger ce paiement récurrent.",
    create: "Impossible de l’enregistrer. Vérifiez votre connexion et réessayez.",
    endBeforeNext: "Cette date de fin précède la prochaine échéance. Choisissez une date plus tardive, ou aucune.",
    update: "Impossible d’enregistrer vos modifications. Vérifiez votre connexion et réessayez.",
    pause: "Impossible de le mettre en pause. Vérifiez votre connexion et réessayez.",
    resumeEnded: "Sa date de fin est passée. Modifiez la date de fin pour le relancer.",
    resume: "Impossible de le reprendre. Vérifiez votre connexion et réessayez.",
    delete: "Impossible de le supprimer. Vérifiez votre connexion et réessayez.",
    settle: "Impossible de le mettre à jour. Vérifiez votre connexion et réessayez.",
    undo: "Impossible d’annuler. Vérifiez votre connexion et réessayez.",
  },
};

const recurring = { en, fr };
export default recurring;
