import { EMAIL_FOLD_ASSETS } from "../brand/fold.ts";
import { type Block, EMAIL_ASSET_ORIGIN, type EmailOptions } from "./layout.ts";

// The six emails Supabase Auth sends. They are static files with {{ .Placeholders }}
// that Supabase fills in, so they are rendered ahead of time from the shared layout by
// scripts/build-email-templates.ts into supabase/templates/. Fold appears only on the
// two emails the brand rules allow it on (confirm your email, invitation); every
// security email stays plain (see lib/brand/fold.ts).

export type AuthTemplate = {
  /** File name under supabase/templates/. */
  file: string;
  /** The [auth.email.template.<key>] section in supabase/config.toml. */
  key:
    | "confirmation"
    | "invite"
    | "magic_link"
    | "recovery"
    | "email_change"
    | "reauthentication";
  subject: string;
  subjectFr: string;
  build(assetBase: string): EmailOptions;
  /** The same email in French: same design, same Supabase placeholders. */
  buildFr(assetBase: string): EmailOptions;
  /** What the email says instead when the phone app asked for it (IN_APP). */
  inApp?: { build(assetBase: string): EmailOptions; buildFr(assetBase: string): EmailOptions };
};

/**
 * The Go template test Supabase runs to pick a language: the account's
 * user_metadata.locale, set at sign-up and whenever the language is changed.
 * `print` keeps accounts with no locale from being a template error; they get English.
 */
export const IS_FRENCH = `eq (print .Data.locale) "fr"`;

/**
 * What the phone app sends as redirectTo (APP_RESET_MARK in
 * oneledger-mobile/src/features/auth/password-reset.ts must be the same). It is never opened:
 * it only says who asked. It is on the Site URL's host, so Supabase always accepts it.
 */
export const APP_RESET_MARK = "https://www.oneledger.me/app-reset";

/**
 * True when the phone app asked. The app takes a code, and the website's link finishes only in
 * the browser that asked, so each gets its own email. Anything but the app's mark means the
 * website: Supabase swaps an address it doesn't know for the bare Site URL, so that proves nothing.
 */
export const IN_APP = `eq (print .RedirectTo) "${APP_RESET_MARK}"`;

/** The whole template file: the reader's language, and the app's version where there is one. */
export const templateFile = (t: AuthTemplate, render: (o: EmailOptions) => string): string => {
  const pick = (web: EmailOptions, app?: EmailOptions) =>
    app ? `{{ if ${IN_APP} }}${render(app)}{{ else }}${render(web)}{{ end }}` : render(web);
  return `{{ if ${IS_FRENCH} }}${pick(t.buildFr(ASSET_BASE), t.inApp?.buildFr(ASSET_BASE))}{{ else }}${
    pick(t.build(ASSET_BASE), t.inApp?.build(ASSET_BASE))
  }{{ end }}\n`;
};

/** A subject holding both languages, for supabase/config.toml and the dashboard. */
export const bilingualSubject = (t: AuthTemplate): string =>
  `{{ if ${IS_FRENCH} }}${t.subjectFr}{{ else }}${t.subject}{{ end }}`;

/** The images are served from the app's host (see EMAIL_ASSET_ORIGIN); links in the footer go to the site. */
export const ASSET_BASE = EMAIL_ASSET_ORIGIN;

const mascot = (pose: "confirm-email" | "invitation") => {
  const asset = EMAIL_FOLD_ASSETS[pose];
  return {
    src: `${ASSET_BASE}${asset.path}`,
    width: asset.width,
    height: asset.height,
  };
};

const IGNORE = "If you didn't ask for this, you can safely ignore this email.";
const noShare =
  "Never share this code with anyone. OneLedger will never ask for it.";

const ENGLISH: Omit<AuthTemplate, "subjectFr" | "buildFr">[] = [
  {
    file: "confirmation.html",
    key: "confirmation",
    subject: "Confirm your OneLedger email",
    build: (assetBase) => ({
      preheader: "Your OneLedger code is {{ .Token }}",
      heading: "Confirm your email",
      assetBase,
      homeUrl: "{{ .SiteURL }}",
      mascot: mascot("confirm-email"),
      reason:
        "You're getting this because someone started a OneLedger account with this address.",
      blocks: [
        {
          type: "p",
          html:
            "Welcome to OneLedger. Enter this code in the app or on the website to finish creating your account.",
        },
        {
          type: "code",
          code: "{{ .Token }}",
          hint: `Works for one hour. ${noShare}`,
        },
        { type: "small", html: "Rather tap a link? Use the button instead." },
        {
          type: "button",
          label: "Confirm my email",
          href: "{{ .RedirectTo }}?token_hash={{ .TokenHash }}&amp;type=email",
        },
        {
          type: "note",
          html:
            `Didn't sign up? ${IGNORE} No account is used until the code is entered.`,
        },
      ] satisfies Block[],
    }),
  },
  {
    file: "invite.html",
    key: "invite",
    subject: "You've been invited to OneLedger",
    build: (assetBase) => ({
      preheader: "Accept your invitation and choose a password.",
      heading: "You're invited to OneLedger",
      assetBase,
      homeUrl: "{{ .SiteURL }}",
      mascot: mascot("invitation"),
      reason:
        "You're getting this because someone invited this address to OneLedger.",
      blocks: [
        {
          type: "p",
          html:
            "You've been invited to join OneLedger. Accept the invitation to choose your password and get started.",
        },
        {
          type: "button",
          label: "Accept invitation",
          href: "{{ .ConfirmationURL }}",
        },
        { type: "note", html: `Not expecting this? ${IGNORE}` },
      ],
    }),
  },
  {
    file: "magic_link.html",
    key: "magic_link",
    subject: "Your OneLedger sign-in code",
    build: (assetBase) => ({
      preheader: "Your sign-in code is {{ .Token }}",
      heading: "Your sign-in code",
      assetBase,
      homeUrl: "{{ .SiteURL }}",
      reason:
        "You're getting this because a sign-in was requested for this address.",
      blocks: [
        { type: "p", html: "Enter this code to sign in to OneLedger." },
        {
          type: "code",
          code: "{{ .Token }}",
          hint: `Works for one hour. ${noShare}`,
        },
        { type: "small", html: "Or tap the button to sign in on this device." },
        { type: "button", label: "Sign in", href: "{{ .ConfirmationURL }}" },
        {
          type: "note",
          warn: true,
          html:
            `Didn't try to sign in? ${IGNORE} If you keep getting these, change your password.`,
        },
      ],
    }),
  },
  {
    file: "recovery.html",
    key: "recovery",
    subject: "Reset your OneLedger password",
    build: (assetBase) => ({
      preheader: "Choose a new password for your OneLedger account.",
      heading: "Reset your password",
      assetBase,
      homeUrl: "{{ .SiteURL }}",
      reason:
        "You're getting this because a password reset was requested for this address.",
      blocks: [
        {
          type: "p",
          html:
            "We got a request to reset the password for your OneLedger account. Tap the button to choose a new one.",
        },
        {
          type: "button",
          label: "Choose a new password",
          href: "{{ .ConfirmationURL }}",
        },
        {
          type: "small",
          html:
            "Open the link in the same browser where you asked for the reset.",
        },
        {
          type: "note",
          warn: true,
          html: `Didn't ask for this? ${IGNORE} Your password stays the same.`,
        },
      ],
    }),
  },
  {
    file: "email_change.html",
    key: "email_change",
    subject: "Confirm your new OneLedger email",
    build: (assetBase) => ({
      preheader: "Confirm the change to {{ .NewEmail }}.",
      heading: "Confirm your new email",
      assetBase,
      homeUrl: "{{ .SiteURL }}",
      reason:
        "You're getting this because an email change was requested on a OneLedger account.",
      blocks: [
        {
          type: "p",
          html:
            "You asked to change the email on your OneLedger account from <strong>{{ .Email }}</strong> to <strong>{{ .NewEmail }}</strong>.",
        },
        {
          type: "button",
          label: "Confirm new email",
          href: "{{ .ConfirmationURL }}",
        },
        {
          type: "note",
          warn: true,
          html:
            `Didn't ask for this? ${IGNORE} Then change your password, in case someone else has access.`,
        },
      ],
    }),
  },
  {
    file: "reauthentication.html",
    key: "reauthentication",
    subject: "Your OneLedger confirmation code",
    build: (assetBase) => ({
      preheader: "Your confirmation code is {{ .Token }}",
      heading: "Confirm it's you",
      assetBase,
      homeUrl: "{{ .SiteURL }}",
      reason:
        "You're getting this because a sensitive change was started on your OneLedger account.",
      blocks: [
        {
          type: "p",
          html:
            "Enter this code to confirm a sensitive change to your account.",
        },
        {
          type: "code",
          code: "{{ .Token }}",
          hint: `Works for a short time. ${noShare}`,
        },
        {
          type: "note",
          warn: true,
          html: "Didn't start a change? Change your password right away.",
        },
      ],
    }),
  },
];

const IGNORE_FR = "Si vous n'êtes pas à l'origine de cette demande, vous pouvez ignorer cet e-mail.";
const noShareFr = "Ne communiquez ce code à personne. OneLedger ne vous le demandera jamais.";

const french = (assetBase: string, options: Omit<EmailOptions, "assetBase" | "homeUrl" | "lang">): EmailOptions => ({
  ...options,
  assetBase,
  homeUrl: "{{ .SiteURL }}",
  lang: "fr",
});

const FRENCH: Record<AuthTemplate["key"], Pick<AuthTemplate, "subjectFr" | "buildFr">> = {
  confirmation: {
    subjectFr: "Confirmez votre e-mail OneLedger",
    buildFr: (assetBase) =>
      french(assetBase, {
        preheader: "Votre code OneLedger est {{ .Token }}",
        heading: "Confirmez votre e-mail",
        mascot: mascot("confirm-email"),
        reason: "Vous recevez ce message parce qu'un compte OneLedger a été créé avec cette adresse.",
        blocks: [
          { type: "p", html: "Bienvenue sur OneLedger. Saisissez ce code dans l'application ou sur le site pour terminer la création de votre compte." },
          { type: "code", code: "{{ .Token }}", hint: `Valable une heure. ${noShareFr}` },
          { type: "small", html: "Vous préférez toucher un lien\u00a0? Utilisez plutôt le bouton." },
          { type: "button", label: "Confirmer mon e-mail", href: "{{ .RedirectTo }}?token_hash={{ .TokenHash }}&amp;type=email" },
          { type: "note", html: `Vous ne vous êtes pas inscrit\u00a0? ${IGNORE_FR} Aucun compte n'est utilisé tant que le code n'est pas saisi.` },
        ],
      }),
  },
  invite: {
    subjectFr: "Vous êtes invité sur OneLedger",
    buildFr: (assetBase) =>
      french(assetBase, {
        preheader: "Acceptez votre invitation et choisissez un mot de passe.",
        heading: "Vous êtes invité sur OneLedger",
        mascot: mascot("invitation"),
        reason: "Vous recevez ce message parce que quelqu'un a invité cette adresse sur OneLedger.",
        blocks: [
          { type: "p", html: "Vous êtes invité à rejoindre OneLedger. Acceptez l'invitation pour choisir votre mot de passe et commencer." },
          { type: "button", label: "Accepter l'invitation", href: "{{ .ConfirmationURL }}" },
          { type: "note", html: `Vous ne l'attendiez pas\u00a0? ${IGNORE_FR}` },
        ],
      }),
  },
  magic_link: {
    subjectFr: "Votre code de connexion OneLedger",
    buildFr: (assetBase) =>
      french(assetBase, {
        preheader: "Votre code de connexion est {{ .Token }}",
        heading: "Votre code de connexion",
        reason: "Vous recevez ce message parce qu'une connexion a été demandée pour cette adresse.",
        blocks: [
          { type: "p", html: "Saisissez ce code pour vous connecter à OneLedger." },
          { type: "code", code: "{{ .Token }}", hint: `Valable une heure. ${noShareFr}` },
          { type: "small", html: "Ou touchez le bouton pour vous connecter sur cet appareil." },
          { type: "button", label: "Se connecter", href: "{{ .ConfirmationURL }}" },
          { type: "note", warn: true, html: `Vous n'avez pas essayé de vous connecter\u00a0? ${IGNORE_FR} Si ces messages se répètent, changez votre mot de passe.` },
        ],
      }),
  },
  recovery: {
    subjectFr: "Réinitialisez votre mot de passe OneLedger",
    buildFr: (assetBase) =>
      french(assetBase, {
        preheader: "Choisissez un nouveau mot de passe pour votre compte OneLedger.",
        heading: "Réinitialisez votre mot de passe",
        reason: "Vous recevez ce message parce qu'une réinitialisation du mot de passe a été demandée pour cette adresse.",
        blocks: [
          { type: "p", html: "Nous avons reçu une demande de réinitialisation du mot de passe de votre compte OneLedger. Touchez le bouton pour en choisir un nouveau." },
          { type: "button", label: "Choisir un nouveau mot de passe", href: "{{ .ConfirmationURL }}" },
          { type: "small", html: "Ouvrez le lien dans le navigateur où vous avez fait la demande." },
          { type: "note", warn: true, html: `Vous n'avez rien demandé\u00a0? ${IGNORE_FR} Votre mot de passe ne change pas.` },
        ],
      }),
  },
  email_change: {
    subjectFr: "Confirmez votre nouvel e-mail OneLedger",
    buildFr: (assetBase) =>
      french(assetBase, {
        preheader: "Confirmez le changement vers {{ .NewEmail }}.",
        heading: "Confirmez votre nouvel e-mail",
        reason: "Vous recevez ce message parce qu'un changement d'e-mail a été demandé sur un compte OneLedger.",
        blocks: [
          { type: "p", html: "Vous avez demandé à remplacer l'e-mail de votre compte OneLedger, <strong>{{ .Email }}</strong>, par <strong>{{ .NewEmail }}</strong>." },
          { type: "button", label: "Confirmer le nouvel e-mail", href: "{{ .ConfirmationURL }}" },
          { type: "note", warn: true, html: `Vous n'avez rien demandé\u00a0? ${IGNORE_FR} Changez alors votre mot de passe, au cas où quelqu'un d'autre aurait accès à votre compte.` },
        ],
      }),
  },
  reauthentication: {
    subjectFr: "Votre code de confirmation OneLedger",
    buildFr: (assetBase) =>
      french(assetBase, {
        preheader: "Votre code de confirmation est {{ .Token }}",
        heading: "Confirmez votre identité",
        reason: "Vous recevez ce message parce qu'une modification sensible a été lancée sur votre compte OneLedger.",
        blocks: [
          { type: "p", html: "Saisissez ce code pour confirmer une modification sensible de votre compte." },
          { type: "code", code: "{{ .Token }}", hint: `Valable peu de temps. ${noShareFr}` },
          { type: "note", warn: true, html: "Vous n'avez lancé aucune modification\u00a0? Changez votre mot de passe sans attendre." },
        ],
      }),
  },
};

const versionsOf = (key: AuthTemplate["key"]): AuthTemplate => ({ ...ENGLISH.find((t) => t.key === key)!, ...FRENCH[key] });

/** The reset email for the phone app: the same email with a code in place of the link. */
const RECOVERY_IN_APP: NonNullable<AuthTemplate["inApp"]> = {
  build: (assetBase) => ({
    ...versionsOf("recovery").build(assetBase),
    preheader: "Your OneLedger code is {{ .Token }}",
    blocks: [
      { type: "p", html: "We got a request to reset the password for your OneLedger account. Enter this code in the app to choose a new one." },
      { type: "code", code: "{{ .Token }}", hint: `Works for one hour. ${noShare}` },
      { type: "note", warn: true, html: `Didn't ask for this? ${IGNORE} Your password stays the same.` },
    ],
  }),
  buildFr: (assetBase) => ({
    ...versionsOf("recovery").buildFr(assetBase),
    preheader: "Votre code OneLedger est {{ .Token }}",
    blocks: [
      { type: "p", html: "Nous avons reçu une demande de réinitialisation du mot de passe de votre compte OneLedger. Saisissez ce code dans l'application pour en choisir un nouveau." },
      { type: "code", code: "{{ .Token }}", hint: `Valable une heure. ${noShareFr}` },
      { type: "note", warn: true, html: `Vous n'avez rien demandé\u00a0? ${IGNORE_FR} Votre mot de passe ne change pas.` },
    ],
  }),
};

export const AUTH_TEMPLATES: AuthTemplate[] = ENGLISH.map((t) => ({
  ...t,
  ...FRENCH[t.key],
  ...(t.key === "recovery" ? { inApp: RECOVERY_IN_APP } : {}),
}));
