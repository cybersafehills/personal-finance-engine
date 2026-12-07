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
  build(assetBase: string): EmailOptions;
};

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

export const AUTH_TEMPLATES: AuthTemplate[] = [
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
