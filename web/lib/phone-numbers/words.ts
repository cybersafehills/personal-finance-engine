// The text message and the errors of number verification, in the languages the app
// offers. The app says which it is showing; the web pages are English. The French
// text message stays plain ASCII so it fits one SMS.

export type SmsLocale = "en" | "fr";

export const smsLocale = (value: unknown): SmsLocale => (value === "fr" ? "fr" : "en");

const en = {
  sms: (code: string) => `${code} is your OneLedger code. It expires in 10 minutes. Never share it.`,
  unavailable: "Phone verification is unavailable right now.",
  reauth: "Sign out and sign in again to change your primary number, then return here.",
  sendFailed: "Couldn't send the code. Try again in a moment.",
  limited: "Too many codes have been sent. Try again later.",
  badNumber: "Enter a Rwandan mobile number, e.g. 078 812 3456.",
  alreadyVerified: "You've already verified that number.",
  full: "You can keep up to 3 numbers. Remove one first.",
  wait: (seconds: number) => `Wait ${seconds} seconds before asking for another code.`,
  codeShape: "Enter the 6-digit code.",
  expired: "That code has expired. Ask for a new one.",
  checkFailed: "Couldn't check the code. Try again.",
  wrong: "That code isn't right. Ask for a new one.",
  triesLeft: (left: number) => `That code isn't right. ${left} tries left.`,
  locked: "Too many wrong tries. Ask for a new code.",
  updateFailed: "Couldn't update your numbers. Try again.",
};

const fr: typeof en = {
  sms: (code) => `${code} est votre code OneLedger. Il expire dans 10 minutes. Ne le partagez jamais.`,
  unavailable: "La vérification des numéros est indisponible pour le moment.",
  reauth: "Déconnectez-vous puis reconnectez-vous pour changer votre numéro principal, puis revenez ici.",
  sendFailed: "Impossible d'envoyer le code. Réessayez dans un instant.",
  limited: "Trop de codes ont été envoyés. Réessayez plus tard.",
  badNumber: "Saisissez un numéro mobile rwandais, par exemple 078 812 3456.",
  alreadyVerified: "Vous avez déjà vérifié ce numéro.",
  full: "Vous pouvez garder jusqu'à 3 numéros. Retirez-en un d'abord.",
  wait: (seconds) => `Attendez ${seconds} secondes avant de demander un autre code.`,
  codeShape: "Saisissez le code à 6 chiffres.",
  expired: "Ce code a expiré. Demandez-en un nouveau.",
  checkFailed: "Impossible de vérifier le code. Réessayez.",
  wrong: "Ce code n'est pas le bon. Demandez-en un nouveau.",
  triesLeft: (left) => `Ce code n'est pas le bon. Essais restants\u00a0: ${left}.`,
  locked: "Trop d'essais. Demandez un nouveau code.",
  updateFailed: "Impossible de mettre à jour vos numéros. Réessayez.",
};

export const PHONE_SERVER_WORDS: Record<SmsLocale, typeof en> = { en, fr };
