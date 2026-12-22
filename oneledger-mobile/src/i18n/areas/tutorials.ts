// Words for the animated tutorials (features/guides/tutorial) and the Home card that leads to the
// first one. English is the source; French must have the same shape, or tsc fails.
//
// Automatic Tracking: name no Apple or Android control here. The last setup step differs by iOS
// version, so the setup screens say exactly what to press; a tutorial says what to expect. And
// never say tracking works because setup was finished: only a real message shows that.

import type { Step } from "./quickActions";

const en = {
  recording: {
    ios: [
      { title: "A mobile money message arrives", detail: "You get one each time you pay or receive money." },
      { title: "OneLedger adds it for you", detail: "Once tracking is set up, it goes into your transactions. You type nothing." },
      { title: "This circle starts the setup", detail: "It keeps moving beside your picture until setup is finished." },
      { title: "First, add the shortcut", detail: "It is a small helper for Apple’s Shortcuts app. OneLedger gives it to you." },
      { title: "Then, check it", detail: "OneLedger sends a test. If your iPhone asks for permission, allow it." },
      { title: "Last, turn it on", detail: "Apple asks you to do this part yourself. OneLedger shows the steps for your iPhone." },
      { title: "A real message proves it works", detail: "After your next mobile money message, look for it in your transactions." },
    ] as Step[],
    android: [
      { title: "A mobile money message arrives", detail: "You get one each time you pay or receive money." },
      { title: "OneLedger adds it for you", detail: "Once tracking is set up, it goes into your transactions. You type nothing." },
      { title: "This circle starts the setup", detail: "It keeps moving beside your picture until setup is finished." },
      { title: "First, see what it reads", detail: "OneLedger looks for mobile money notifications and ignores the rest." },
      { title: "Then, connect this phone", detail: "New messages go to your mobile money account in OneLedger." },
      { title: "Last, turn it on", detail: "You allow this part yourself. OneLedger opens the right page on your phone." },
      { title: "A real message proves it works", detail: "After your next mobile money message, look for it in your transactions." },
    ] as Step[],
    setUp: "Set it up now",
    finish: "Finish setup",
    done: "Done",
    /** Inside onboarding, before the real setup. */
    journey: { title: "Set up Automatic Tracking", body: "Your mobile money is then added for you." },
    /** What the drawn phone says. */
    phone: { sender: "Mobile Money", message: "You sent RWF 2,000 to Aline", now: "now", transactions: "Transactions", person: "Aline", amount: "−RWF 2,000", balance: "Balance", recent: "Recent" },
    /** The bubble that points at the moving circle on Home. */
    card: {
      close: "Close the Automatic Tracking reminder",
      fresh: { title: "Set up Automatic Tracking", body: "It adds your mobile money for you.", action: "Show me" },
      resume: { title: "Set up Automatic Tracking", body: "You stopped part way.", action: "Continue" },
      ready: { title: "Set up Automatic Tracking", body: "It adds your mobile money for you.", action: "Set it up" },
      finish: { title: "Finish Automatic Tracking", body: "Your setup isn’t complete.", action: "Finish" },
    },
  },
};

export type TutorialWords = typeof en;

const fr: TutorialWords = {
  recording: {
    ios: [
      { title: "Un message Mobile Money arrive", detail: "Vous en recevez un à chaque paiement envoyé ou reçu." },
      { title: "OneLedger l’ajoute pour vous", detail: "Une fois le suivi configuré, il rejoint vos transactions. Vous ne tapez rien." },
      { title: "Ce cercle lance la configuration", detail: "Il tourne à côté de votre photo jusqu’à la fin de la configuration." },
      { title: "D’abord, ajoutez le raccourci", detail: "C’est un petit assistant pour l’app Raccourcis d’Apple. OneLedger vous le donne." },
      { title: "Ensuite, vérifiez-le", detail: "OneLedger envoie un test. Si votre iPhone demande une autorisation, acceptez." },
      { title: "Enfin, activez-le", detail: "Apple vous demande de le faire vous-même. OneLedger montre les étapes pour votre iPhone." },
      { title: "Un vrai message le confirme", detail: "Après votre prochain message Mobile Money, cherchez-le dans vos transactions." },
    ],
    android: [
      { title: "Un message Mobile Money arrive", detail: "Vous en recevez un à chaque paiement envoyé ou reçu." },
      { title: "OneLedger l’ajoute pour vous", detail: "Une fois le suivi configuré, il rejoint vos transactions. Vous ne tapez rien." },
      { title: "Ce cercle lance la configuration", detail: "Il tourne à côté de votre photo jusqu’à la fin de la configuration." },
      { title: "D’abord, voyez ce qui est lu", detail: "OneLedger cherche les notifications Mobile Money et ignore le reste." },
      { title: "Ensuite, connectez ce téléphone", detail: "Les nouveaux messages vont sur votre compte Mobile Money dans OneLedger." },
      { title: "Enfin, activez-le", detail: "Vous donnez cet accès vous-même. OneLedger ouvre la bonne page du téléphone." },
      { title: "Un vrai message le confirme", detail: "Après votre prochain message Mobile Money, cherchez-le dans vos transactions." },
    ],
    setUp: "Configurer maintenant",
    finish: "Terminer la configuration",
    done: "Terminé",
    journey: { title: "Configurez le suivi automatique", body: "Votre Mobile Money s’ajoute ensuite pour vous." },
    phone: { sender: "Mobile Money", message: "Vous avez envoyé 2 000 RWF à Aline", now: "maint.", transactions: "Transactions", person: "Aline", amount: "−2 000 RWF", balance: "Solde", recent: "Récentes" },
    card: {
      close: "Fermer le rappel Suivi automatique",
      fresh: { title: "Configurez le suivi automatique", body: "Il ajoute votre Mobile Money.", action: "Montrez-moi" },
      resume: { title: "Configurez le suivi automatique", body: "Vous vous êtes arrêté en route.", action: "Continuer" },
      ready: { title: "Configurez le suivi automatique", body: "Il ajoute votre Mobile Money.", action: "Configurer" },
      finish: { title: "Terminez le suivi automatique", body: "La configuration n’est pas complète.", action: "Terminer" },
    },
  },
};

export default { en, fr };
