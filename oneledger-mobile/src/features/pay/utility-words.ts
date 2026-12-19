// Words for buying airtime and electricity. English is used today; the French sits
// beside it in the same shape, so it can move into src/i18n when that lands.
// French needs a native speaker's review before anyone sees it.

const en = {
  airtimeTitle: "Buy airtime",
  electricityTitle: "Buy electricity",
  whoLabel: "Who is the airtime for?",
  mine: "My number",
  other: "Someone else",
  toPrimary: (number: string) => `For ${number}, your number.`,
  toThisPhone: "For the phone you dial from.",
  receiverNumber: "Receiver's number",
  receiverName: "Receiver's name (optional)",
  meterLabel: "Meter",
  newMeter: "New meter",
  mainMeter: "Main",
  meterNumber: "Meter number",
  meterName: "Meter name (optional)",
  remember: "Remember this meter",
  makeMain: "Make it my main meter",
  amount: "Amount (RWF)",
  loadingAccounts: "Loading your accounts…",
  accountsFailed: "Couldn't load your accounts. Go back and try again.",
  noAccount: "You need an MTN MoMo account in OneLedger to buy this.",
  pay: "Pay",
  payNote: "Opens your dialer. You approve with your PIN on your phone; OneLedger sends no money.",
  badNumber: "Enter a Rwandan mobile number, like 078 812 3456.",
  badMeter: "A meter number is 6 to 20 digits.",
  badAmount: "Enter an amount greater than zero, in whole RWF.",
  chooseAccount: "Choose the account to pay from.",
  failed: "Couldn't prepare this payment. Try again.",
  meterNotSaved: "The meter couldn't be saved.",
};

export type UtilityWords = typeof en;

const fr: UtilityWords = {
  airtimeTitle: "Acheter du crédit",
  electricityTitle: "Acheter de l'électricité",
  whoLabel: "Pour qui est le crédit ?",
  mine: "Mon numéro",
  other: "Quelqu'un d'autre",
  toPrimary: (number) => `Pour le ${number}, votre numéro.`,
  toThisPhone: "Pour le téléphone avec lequel vous composez.",
  receiverNumber: "Numéro du destinataire",
  receiverName: "Nom du destinataire (facultatif)",
  meterLabel: "Compteur",
  newMeter: "Nouveau compteur",
  mainMeter: "Principal",
  meterNumber: "Numéro du compteur",
  meterName: "Nom du compteur (facultatif)",
  remember: "Retenir ce compteur",
  makeMain: "En faire mon compteur principal",
  amount: "Montant (RWF)",
  loadingAccounts: "Chargement de vos comptes…",
  accountsFailed: "Impossible de charger vos comptes. Revenez en arrière et réessayez.",
  noAccount: "Il vous faut un compte MTN MoMo dans OneLedger pour cet achat.",
  pay: "Payer",
  payNote: "Ouvre votre clavier d'appel. Vous confirmez avec votre code sur votre téléphone ; OneLedger n'envoie pas d'argent.",
  badNumber: "Saisissez un numéro mobile rwandais, comme 078 812 3456.",
  badMeter: "Un numéro de compteur a de 6 à 20 chiffres.",
  badAmount: "Saisissez un montant supérieur à zéro, en RWF sans décimales.",
  chooseAccount: "Choisissez le compte à débiter.",
  failed: "Impossible de préparer ce paiement. Réessayez.",
  meterNotSaved: "Le compteur n'a pas pu être enregistré.",
};

export const UTILITY_WORDS = { en, fr };
