// Words for the three iPhone tutorials under Settings › Widgets & quick actions. English is the
// source; French must have the same shape, or tsc fails.
//
// `actions` must match the names iOS shows (plugins/ios-native-actions.cjs and
// ios-actions-strings.cjs), and `phone` Apple's own button names in each language. The first is
// tested; the French button names were read from iOS 27.2.

export type Step = { title: string; detail: string };
export type Use = { title: string; detail: string };

const en = {
  actions: {
    send: "Send money",
    ussd: "Quick USSD",
    scan: "Scan to pay",
    expense: "Record expense",
    request: "Request money",
    income: "Record income",
    airtime: "Buy airtime",
    wallets: "Wallets",
  },
  /** The small widget's shorter names. */
  short: { send: "Send", ussd: "USSD", scan: "Scan" },
  /** What the drawn iPhone says. */
  phone: {
    date: "Tuesday 22 December",
    editHome: "Edit Home Screen",
    addWidget: "Add Widget",
    placeWidget: "Add Widget",
    addWidgets: "Add Widgets",
    editWidget: "Edit Widget",
    customize: "Customize",
    addControl: "Add a Control",
    settings: "Settings",
    battery: "Battery",
    focus: "Focus",
    actionButton: "Action Button",
    shortcut: "Shortcut",
    chooseShortcut: "Choose a Shortcut…",
    firstAction: "Primary action",
    secondAction: "Second action",
    weather: "Weather",
    calendar: "Calendar",
    listening: "Listening…",
    siriPhrase: "“Record an expense in OneLedger”",
    scanHint: "Point at the payment code",
    sendTo: "Send to",
    sendToHint: "Phone number or code",
    amount: "Amount",
    review: "Review",
    category: "Category",
    transport: "Transport",
    wallet: "Wallet",
    cash: "Cash",
    save: "Save",
    airtimeAndData: "Airtime and data",
    electricity: "Electricity",
    water: "Water",
    ofTotal: "RWF of 250,000",
    daysToGo: "9 days to go",
    amount84: "84,500",
  },
  player: {
    choose: "Choose a walkthrough",
    play: "Play",
    pause: "Pause",
    again: "Watch again",
    back: "Previous step",
    next: "Next step",
    step: (n: number, total: number) => `Step ${n} of ${total}`,
  },
  usesTitle: "When it helps",
  safety: "These open the right page in OneLedger. They never send money, and they never show your balance.",
  openShortcuts: "Open the Shortcuts app",
  openShortcutsFailed: "Couldn't open the Shortcuts app. You can open it from your Home Screen.",
  shortcuts: {
    intro: "Go straight to a task without opening the app first.",
    walks: {
      icon: {
        label: "Hold the icon",
        steps: [
          { title: "Touch and hold OneLedger", detail: "Find the icon on your Home Screen." },
          { title: "Choose what to do", detail: "Four quick actions appear." },
          { title: "The page opens", detail: "Check the payment before you confirm it." },
        ] as Step[],
      },
      button: {
        label: "Action Button",
        steps: [
          { title: "Open Settings, then Action Button", detail: "It's there only if your iPhone has this button." },
          { title: "Swipe to Shortcut", detail: "Then tap Choose a Shortcut." },
          { title: "Pick OneLedger, then Send money", detail: "You set this up only once." },
          { title: "Press and hold the button", detail: "Send money opens. You still review and confirm." },
        ] as Step[],
      },
      siri: {
        label: "Ask Siri",
        steps: [
          { title: "Call Siri", detail: "Say “Siri”, or hold the side button." },
          { title: "Say what you want", detail: "There is nothing to set up." },
          { title: "Fill in the expense", detail: "Handy right after you pay in cash." },
        ] as Step[],
      },
    },
    uses: [
      { title: "At a shop counter", detail: "Hold the icon, choose Scan to pay and point at the code." },
      { title: "Sending money to family", detail: "Set the Action Button to Send money." },
      { title: "You just paid cash", detail: "Ask Siri to record it before you forget." },
    ] as Use[],
  },
  screens: {
    intro: "Keep what you do most one tap away.",
    walks: {
      home: {
        label: "Home Screen",
        steps: [
          { title: "Touch and hold an empty spot", detail: "Wait until the icons shake." },
          { title: "Tap Edit, then Add Widget", detail: "At the top left: a brush, a plus or the word Edit." },
          { title: "Search for OneLedger", detail: "Swipe to a size with 2, 4 or 8 buttons, then tap Add Widget." },
          { title: "Tap Done", detail: "At the top right: a tick or the word Done." },
          { title: "Tap Send", detail: "Each half of the small widget is its own button." },
          { title: "Send money opens", detail: "You still review and confirm." },
        ] as Step[],
      },
      edit: {
        label: "Change buttons",
        steps: [
          { title: "Touch and hold the widget", detail: "Then tap Edit Widget in the menu." },
          { title: "Tap Second action", detail: "Primary action changes the first button." },
          { title: "Choose another action", detail: "Here, Scan to pay replaces Quick USSD." },
          { title: "Your widget changes", detail: "Tap outside the settings to finish." },
        ] as Step[],
      },
      lock: {
        label: "Lock Screen",
        steps: [
          { title: "Touch and hold the Lock Screen", detail: "Tap Customize. If it asks, choose the Lock Screen." },
          { title: "Tap Add Widgets", detail: "It's under the clock, or near the bottom." },
          { title: "Choose OneLedger", detail: "Then tap the widget to add it." },
          { title: "Choose what it opens", detail: "Tap the new widget and pick Quick USSD, then tap Done." },
          { title: "Tap it when you need it", detail: "It stays on your Lock Screen." },
          { title: "Quick USSD opens", detail: "Unlock your iPhone first if it asks." },
        ] as Step[],
      },
    },
    uses: [
      { title: "Paying someone every week", detail: "Tap Send on the small widget." },
      { title: "Airtime running low", detail: "Tap Quick USSD from the Lock Screen." },
      { title: "Noting the day's spending", detail: "The medium widget has Record expense." },
    ] as Use[],
  },
  budget: {
    title: "Left to spend",
    intro: "See what remains of your budget without opening the app.",
    toggle: "Show my budget",
    toggleFooter: (space: string) => `For ${space} on this iPhone. Anyone who can see your unlocked iPhone can read it.`,
    saveFailed: "Couldn't save this choice. Try again.",
    addTitle: "Add it to your Home Screen",
    steps: [
      { title: "Touch and hold an empty spot", detail: "Turn the widget on above first." },
      { title: "Tap Edit, then Add Widget", detail: "At the top left: a brush, a plus or the word Edit." },
      { title: "Search for OneLedger", detail: "Swipe to Left to spend, then tap Add Widget." },
      { title: "Tap Done", detail: "At the top right: a tick or the word Done." },
      { title: "Look whenever you like", detail: "The bar shows how much is left. Tap it to open Budgets." },
    ] as Step[],
    privacyTitle: "How it stays private",
    privacy: [
      { title: "Hidden while your iPhone is locked", detail: "On the Lock Screen the amount appears after Face ID or your passcode." },
      { title: "Follows your privacy settings", detail: "Hide amounts in OneLedger and the widget hides them too." },
      { title: "Cleared when you sign out", detail: "Switching to another Space clears it as well." },
    ] as Use[],
    updates: "It updates when you open OneLedger. If the amount isn't from today, the widget shows its date.",
  },
  controls: {
    intro: "Reach OneLedger from any app, or from the Lock Screen.",
    walks: {
      center: {
        label: "Control Center",
        steps: [
          { title: "Swipe down from the top right", detail: "This opens Control Center." },
          { title: "Tap the plus button", detail: "It's at the top left." },
          { title: "Tap Add a Control", detail: "It's at the bottom of the screen." },
          { title: "Search for OneLedger", detail: "Then tap Scan to pay." },
          { title: "Tap it from anywhere", detail: "Swipe down in any app and it's there." },
          { title: "Scan to pay opens", detail: "Check the payment before you confirm it." },
        ] as Step[],
      },
      lock: {
        label: "Lock Screen button",
        steps: [
          { title: "Touch and hold the Lock Screen", detail: "Tap Customize. If it asks, choose the Lock Screen." },
          { title: "Remove a button you don't use", detail: "Tap the minus on the torch or the camera." },
          { title: "Tap the plus, then find OneLedger", detail: "Choose Send money, then tap Done." },
          { title: "Touch and hold the button", detail: "Your iPhone asks for Face ID or your passcode first." },
          { title: "Send money opens", detail: "You still review and confirm." },
        ] as Step[],
      },
    },
    uses: [
      { title: "Paying while on a call", detail: "Swipe down and tap Scan to pay. The call carries on." },
      { title: "In the middle of another app", detail: "Record an expense without looking for OneLedger." },
      { title: "You never use the torch button", detail: "Give its place to the action you use most." },
    ] as Use[],
  },
};

export type QuickActionWords = typeof en;

const fr: QuickActionWords = {
  actions: {
    send: "Envoyer de l’argent",
    ussd: "USSD rapide",
    scan: "Scanner pour payer",
    expense: "Enregistrer une dépense",
    request: "Demander un paiement",
    income: "Enregistrer un revenu",
    airtime: "Acheter du crédit",
    wallets: "Portefeuilles",
  },
  short: { send: "Envoyer", ussd: "USSD", scan: "Scanner" },
  phone: {
    date: "Mardi 22 décembre",
    editHome: "Modifier l’écran d’accueil",
    addWidget: "Ajouter un widget",
    placeWidget: "Ajouter le widget",
    addWidgets: "Ajouter des widgets",
    editWidget: "Modifier le widget",
    customize: "Personnaliser",
    addControl: "Ajouter une commande",
    settings: "Réglages",
    battery: "Batterie",
    focus: "Concentration",
    actionButton: "Bouton Action",
    shortcut: "Raccourci",
    chooseShortcut: "Choisir un raccourci…",
    firstAction: "Action principale",
    secondAction: "Deuxième action",
    weather: "Météo",
    calendar: "Calendrier",
    listening: "À l’écoute…",
    siriPhrase: "«\u00a0Enregistrer une dépense dans OneLedger\u00a0»",
    scanHint: "Visez le code de paiement",
    sendTo: "Envoyer à",
    sendToHint: "Numéro ou code marchand",
    amount: "Montant",
    review: "Vérifier",
    category: "Catégorie",
    transport: "Déplacements",
    wallet: "Portefeuille",
    cash: "Espèces",
    save: "Enregistrer",
    airtimeAndData: "Crédit et données",
    electricity: "Électricité",
    water: "Eau",
    ofTotal: "RWF sur 250\u00a0000",
    daysToGo: "Encore 9 jours",
    amount84: "84\u00a0500",
  },
  player: {
    choose: "Choisir une démonstration",
    play: "Lire",
    pause: "Pause",
    again: "Revoir",
    back: "Étape précédente",
    next: "Étape suivante",
    step: (n, total) => `Étape ${n} sur ${total}`,
  },
  usesTitle: "Quand c’est utile",
  safety: "Ces raccourcis ouvrent la bonne page dans OneLedger. Ils n’envoient jamais d’argent et n’affichent jamais votre solde.",
  openShortcuts: "Ouvrir l’app Raccourcis",
  openShortcutsFailed: "Impossible d’ouvrir l’app Raccourcis. Vous pouvez l’ouvrir depuis l’écran d’accueil.",
  shortcuts: {
    intro: "Allez droit à une tâche sans ouvrir l’app d’abord.",
    walks: {
      icon: {
        label: "Maintenir l’icône",
        steps: [
          { title: "Maintenez le doigt sur OneLedger", detail: "L’icône est sur votre écran d’accueil." },
          { title: "Choisissez une action", detail: "Quatre actions rapides apparaissent." },
          { title: "La page s’ouvre", detail: "Vérifiez le paiement avant de le confirmer." },
        ],
      },
      button: {
        label: "Bouton Action",
        steps: [
          { title: "Ouvrez Réglages, puis Bouton Action", detail: "Il n’apparaît que si votre iPhone a ce bouton." },
          { title: "Balayez jusqu’à Raccourci", detail: "Puis touchez Choisir un raccourci." },
          { title: "Choisissez OneLedger, puis Envoyer de l’argent", detail: "Vous ne le réglez qu’une fois." },
          { title: "Maintenez le bouton enfoncé", detail: "Envoyer de l’argent s’ouvre. Vous vérifiez et confirmez toujours." },
        ],
      },
      siri: {
        label: "Demander à Siri",
        steps: [
          { title: "Appelez Siri", detail: "Dites «\u00a0Siri\u00a0» ou maintenez le bouton latéral." },
          { title: "Dites ce que vous voulez", detail: "Il n’y a rien à régler." },
          { title: "Remplissez la dépense", detail: "Pratique juste après un paiement en espèces." },
        ],
      },
    },
    uses: [
      { title: "À la caisse", detail: "Maintenez l’icône, choisissez Scanner pour payer et visez le code." },
      { title: "Envoyer de l’argent à la famille", detail: "Attribuez Envoyer de l’argent au bouton Action." },
      { title: "Vous venez de payer en espèces", detail: "Demandez à Siri de l’enregistrer avant d’oublier." },
    ],
  },
  screens: {
    intro: "Gardez l’essentiel à portée de doigt.",
    walks: {
      home: {
        label: "Écran d’accueil",
        steps: [
          { title: "Maintenez le doigt sur un espace vide", detail: "Attendez que les icônes bougent." },
          { title: "Touchez Modifier, puis Ajouter un widget", detail: "En haut à gauche\u00a0: un pinceau, un plus ou Modifier." },
          { title: "Cherchez OneLedger", detail: "Balayez vers une taille à 2, 4 ou 8 boutons, puis touchez Ajouter le widget." },
          { title: "Touchez OK", detail: "En haut à droite\u00a0: une coche ou le mot OK." },
          { title: "Touchez Envoyer", detail: "Chaque moitié du petit widget est un bouton." },
          { title: "Envoyer de l’argent s’ouvre", detail: "Vous vérifiez et confirmez toujours." },
        ],
      },
      edit: {
        label: "Changer les boutons",
        steps: [
          { title: "Maintenez le doigt sur le widget", detail: "Puis touchez Modifier le widget dans le menu." },
          { title: "Touchez Deuxième action", detail: "Action principale change le premier bouton." },
          { title: "Choisissez une autre action", detail: "Ici, Scanner pour payer remplace USSD rapide." },
          { title: "Votre widget change", detail: "Touchez en dehors des réglages pour terminer." },
        ],
      },
      lock: {
        label: "Écran verrouillé",
        steps: [
          { title: "Maintenez le doigt sur l’écran verrouillé", detail: "Touchez Personnaliser. S’il le demande, choisissez l’écran verrouillé." },
          { title: "Touchez Ajouter des widgets", detail: "C’est sous l’heure ou vers le bas." },
          { title: "Choisissez OneLedger", detail: "Puis touchez le widget pour l’ajouter." },
          { title: "Choisissez ce qu’il ouvre", detail: "Touchez le nouveau widget, choisissez USSD rapide, puis OK." },
          { title: "Touchez-le au besoin", detail: "Il reste sur votre écran verrouillé." },
          { title: "USSD rapide s’ouvre", detail: "Déverrouillez d’abord votre iPhone s’il le demande." },
        ],
      },
    },
    uses: [
      { title: "Payer quelqu’un chaque semaine", detail: "Touchez Envoyer sur le petit widget." },
      { title: "Bientôt plus de crédit", detail: "Touchez USSD rapide sur l’écran verrouillé." },
      { title: "Noter les dépenses du jour", detail: "Le widget moyen contient Enregistrer une dépense." },
    ],
  },
  budget: {
    title: "Reste à dépenser",
    intro: "Voyez ce qu’il reste de votre budget sans ouvrir l’app.",
    toggle: "Afficher mon budget",
    toggleFooter: (space) => `Pour ${space}, sur cet iPhone. Toute personne qui voit votre iPhone déverrouillé peut le lire.`,
    saveFailed: "Impossible d’enregistrer ce choix. Réessayez.",
    addTitle: "L’ajouter à l’écran d’accueil",
    steps: [
      { title: "Maintenez le doigt sur un espace vide", detail: "Activez d’abord le widget ci-dessus." },
      { title: "Touchez Modifier, puis Ajouter un widget", detail: "En haut à gauche\u00a0: un pinceau, un plus ou Modifier." },
      { title: "Cherchez OneLedger", detail: "Balayez jusqu’à Reste à dépenser, puis touchez Ajouter le widget." },
      { title: "Touchez OK", detail: "En haut à droite\u00a0: une coche ou le mot OK." },
      { title: "Regardez quand vous voulez", detail: "La barre montre ce qu’il reste. Touchez-la pour ouvrir Budgets." },
    ],
    privacyTitle: "Comment il reste privé",
    privacy: [
      { title: "Masqué quand l’iPhone est verrouillé", detail: "Sur l’écran verrouillé, le montant apparaît après Face ID ou votre code." },
      { title: "Suit vos réglages de confidentialité", detail: "Si vous masquez les montants dans OneLedger, le widget les masque aussi." },
      { title: "Effacé à la déconnexion", detail: "Changer d’Espace l’efface aussi." },
    ],
    updates: "Il s’actualise quand vous ouvrez OneLedger. Si le montant ne date pas d’aujourd’hui, le widget affiche sa date.",
  },
  controls: {
    intro: "Ouvrez OneLedger depuis n’importe quelle app ou depuis l’écran verrouillé.",
    walks: {
      center: {
        label: "Centre de contrôle",
        steps: [
          { title: "Balayez vers le bas depuis le coin supérieur droit", detail: "Le centre de contrôle s’ouvre." },
          { title: "Touchez le bouton plus", detail: "Il est en haut à gauche." },
          { title: "Touchez Ajouter une commande", detail: "C’est en bas de l’écran." },
          { title: "Cherchez OneLedger", detail: "Puis touchez Scanner pour payer." },
          { title: "Touchez-la de partout", detail: "Balayez vers le bas dans n’importe quelle app\u00a0: elle est là." },
          { title: "Scanner pour payer s’ouvre", detail: "Vérifiez le paiement avant de le confirmer." },
        ],
      },
      lock: {
        label: "Bouton de l’écran verrouillé",
        steps: [
          { title: "Maintenez le doigt sur l’écran verrouillé", detail: "Touchez Personnaliser. S’il le demande, choisissez l’écran verrouillé." },
          { title: "Retirez un bouton inutile", detail: "Touchez le moins sur la lampe ou l’appareil photo." },
          { title: "Touchez le plus, puis cherchez OneLedger", detail: "Choisissez Envoyer de l’argent, puis OK." },
          { title: "Maintenez le doigt sur le bouton", detail: "Votre iPhone demande d’abord Face ID ou votre code." },
          { title: "Envoyer de l’argent s’ouvre", detail: "Vous vérifiez et confirmez toujours." },
        ],
      },
    },
    uses: [
      { title: "Payer pendant un appel", detail: "Balayez vers le bas et touchez Scanner pour payer. L’appel continue." },
      { title: "Au milieu d’une autre app", detail: "Enregistrez une dépense sans chercher OneLedger." },
      { title: "La lampe ne vous sert jamais", detail: "Donnez sa place à l’action que vous utilisez le plus." },
    ],
  },
};

export default { en, fr };
