import { type Block, esc } from "../email/layout.ts";

// The email that carries an advertiser's private link. Staff send it from the
// console; the wording is fixed here so every advertiser gets the same one.

export const LINK_TOKEN = /^[A-Za-z0-9_-]{43}$/;
export const LINK_EMAIL_ADDRESS = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;

export type LinkEmail = { subject: string; preheader: string; heading: string; blocks: Block[]; reason: string };

export function linkEmail(p: { advertiser: string; contact: string | null; url: string; expiresAt: string }): LinkEmail {
  const name = esc(p.advertiser);
  const until = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Kigali" })
    .format(new Date(p.expiresAt));
  return {
    subject: "Prepare your ad on OneLedger",
    preheader: "Your private page is ready: write your ad, add your images and submit it.",
    heading: "Prepare your ad on OneLedger",
    blocks: [
      { type: "p", html: `Hello${p.contact ? ` ${esc(p.contact)}` : ""},` },
      { type: "p", html: `We made a private page where <strong>${name}</strong> can prepare its ads. Write your ad, add your images and submit it. No account is needed.` },
      { type: "button", label: "Open your page", href: esc(p.url) },
      { type: "small", html: `The page is open until ${until}.` },
      {
        type: "list",
        title: "Good to have ready",
        items: [
          "A headline and one line on what people get",
          "Who the offer is for, its terms and its last day",
          "The web address people should reach",
          "Your logo and brand colours. Banners are optional: we build any you skip.",
        ],
      },
      { type: "p", html: "A person on our team checks every ad before it can appear. If something needs to change, you will see a note on the same page." },
      { type: "note", html: `Anyone with this link can prepare ads for ${name}. Please share it only with your own team.` },
      { type: "p", html: "Questions? Reply to this email." },
    ],
    reason: `You're getting this because the OneLedger team invited ${name} to prepare an ad. Not you? You can ignore it.`,
  };
}
