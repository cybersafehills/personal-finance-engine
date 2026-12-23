// French for the iOS system actions (App Intents, App Shortcuts, widgets, controls, icon
// quick actions). The Swift source keeps English literals; Xcode compiles these String
// Catalogs into fr.lproj tables that iOS looks the English text up in.
const { ACTIONS } = require('./ios-native-actions.cjs');

/** English as written in the generated Swift → French. Wording follows the app's own catalogs. */
const FR = {
  'Financial insights': 'Analyses financières',
  'View budgets': 'Voir les budgets',
  'Savings goals': 'Objectifs d’épargne',
  'Review bills': 'Consulter les factures',
  'Wallets': 'Portefeuilles',
  'Open Pay': 'Ouvrir Payer',
  'Send money': 'Envoyer de l’argent',
  'Request money': 'Demander un paiement',
  'Scan to pay': 'Scanner pour payer',
  'Record expense': 'Enregistrer une dépense',
  'Record income': 'Enregistrer un revenu',
  'Open transactions': 'Ouvrir les transactions',
  'Quick USSD': 'USSD rapide',
  'Buy airtime': 'Acheter du crédit',
  'Open utilities': 'Ouvrir les services publics',
  'Open dashboard': 'Ouvrir le tableau de bord',
  // Short names for the small widget, where a label has about half the width.
  'Insights': 'Analyses',
  'Budgets': 'Budgets',
  'Goals': 'Objectifs',
  'Bills': 'Factures',
  'Wallet': 'Porte-\nfeuilles',
  'Pay': 'Payer',
  'Send': 'Envoyer',
  'Request': 'Demander',
  'Scan': 'Scanner',
  'Expense': 'Dépense',
  'Income': 'Revenu',
  'History': 'Historique',
  'USSD': 'USSD',
  'Airtime': 'Crédit',
  'Utilities': 'Services',
  'Home': 'Accueil',
  'Open the protected OneLedger workflow. Review and confirm in the app.':
    'Ouvre l’action protégée dans OneLedger. Vous vérifiez et confirmez dans l’app.',
  'Open OneLedger': 'Ouvrir OneLedger',
  'Action': 'Action',
  'OneLedger action': 'Action OneLedger',
  'Choose an action': 'Choisir une action',
  'Primary action': 'Action principale',
  'Second action': 'Deuxième action',
  'OneLedger actions': 'Actions OneLedger',
  'Open a protected workflow. Account information stays inside OneLedger.':
    'Ouvre une action protégée. Les informations de votre compte restent dans OneLedger.',
  'Open OneLedger to review this action.': 'Ouvrez OneLedger pour vérifier cette action.',
};

/** Siri and Shortcuts phrases. Each must name the app; Xcode writes it as ${applicationName}. */
const PHRASES_FR = {
  'Show insights in': 'Afficher les analyses dans',
  'Open budgets in': 'Ouvrir les budgets dans',
  'Open savings goals in': 'Ouvrir les objectifs d’épargne dans',
  'Review bills in': 'Consulter les factures dans',
  'Open my wallets in': 'Ouvrir mes portefeuilles dans',
  'Open Pay in': 'Ouvrir Payer dans',
  'Send money with': 'Envoyer de l’argent avec',
  'Request money with': 'Demander un paiement avec',
  'Scan a payment code with': 'Scanner un code de paiement avec',
  'Record an expense in': 'Enregistrer une dépense dans',
  'Record income in': 'Enregistrer un revenu dans',
  'Open transactions in': 'Ouvrir les transactions dans',
  'Open USSD services in': 'Ouvrir les services USSD dans',
  'Buy airtime with': 'Acheter du crédit avec',
  'Open utilities in': 'Ouvrir les services publics dans',
  'Open my dashboard in': 'Ouvrir mon tableau de bord dans',
};

function catalog(entries) {
  const strings = {};
  for (const [key, fr] of entries) {
    strings[key] = { extractionState: 'manual', localizations: { fr: { stringUnit: { state: 'translated', value: fr } } } };
  }
  return JSON.stringify({ sourceLanguage: 'en', strings, version: '1.0' }, null, 2) + '\n';
}

/** Localizable.xcstrings: titles, descriptions, widget and control text. */
const localizable = () => catalog(Object.entries(FR));

/** The spoken and typed phrases of the automatic App Shortcuts, English → French. */
function phrasePairs() {
  return ACTIONS.map(([, , , phrase]) => {
    if (!PHRASES_FR[phrase]) throw new Error(`No French for the phrase "${phrase}"`);
    return [`${phrase} \${applicationName}`, `${PHRASES_FR[phrase]} \${applicationName}`];
  });
}

/**
 * fr.lproj/AppShortcuts.strings. A String Catalog would be simpler, but Xcode accepts
 * AppShortcuts.xcstrings only for apps whose minimum is iOS 17, and the app supports 16.4.
 */
const quote = text => `"${text.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`;
const appShortcuts = () => phrasePairs().map(([en, fr]) => `${quote(en)} = ${quote(fr)};`).join('\n') + '\n';

/** For fr.lproj/InfoPlist.strings (app.config.ts): icon quick-action titles are looked up by their English title. */
function quickActionsFr() {
  return Object.fromEntries(require('./ios-widgets.cjs').main.map(([, , title]) => {
    if (!FR[title]) throw new Error(`No French for the quick action "${title}"`);
    return [title, FR[title]];
  }));
}

module.exports = { catalog, FR, PHRASES_FR, localizable, appShortcuts, phrasePairs, quickActionsFr };
