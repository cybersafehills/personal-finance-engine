// DRAFT. Nothing imports or sends this. Preview: deno run --allow-read --allow-write docs/launch/early-access-email.ts <out.html>
//
// For the people on waitlist_signups. Send only when BOTH are true:
//   1. the Android app is public on Google Play in Rwanda;
//   2. website sign-ups are open (Platform Console > Platform > Launch).
// The list does not record a language, so one email carries English, then French.
import { type Block, EMAIL_ASSET_ORIGIN, renderEmail, renderText } from "../../web/lib/email/layout.ts";

export const PLAY_URL = "https://play.google.com/store/apps/details?id=me.oneledger.companion";
const WEB = `<a href="https://app.oneledger.me/signup" style="color:#121212;">app.oneledger.me</a>`;

export const subject = "OneLedger is open: here's your early access";
const preheader = "The Android app is on Google Play in Rwanda. En français plus bas.";
const heading = "You're in.";
const blocks: Block[] = [
  { type: "p", html: "You asked for early access to OneLedger. It's now open, and you're among the first to hear." },
  { type: "p", html: "The Android app is on Google Play in Rwanda. Add your wallets, see where your money goes, and plan ahead. OneLedger never holds your money." },
  { type: "button", label: "Get it on Google Play", href: PLAY_URL },
  { type: "small", html: `On an iPhone or a computer? Use OneLedger in your browser at ${WEB}. The iPhone app comes later.` },
  { type: "p", html: "Tried it? Reply to this email and tell us what worked and what didn't. We read every answer." },
  { type: "note", html: `<strong>En français</strong><br><br>Vous avez demandé un accès anticipé à OneLedger. C'est ouvert, et vous êtes parmi les premiers informés.<br><br>L'application Android est disponible sur Google Play au Rwanda. Ajoutez vos portefeuilles, voyez où va votre argent et préparez la suite. OneLedger ne détient jamais votre argent.<br><br><a href="${PLAY_URL}" style="color:#121212;font-weight:600;">Télécharger sur Google Play</a><br><br>Sur iPhone ou ordinateur ? Utilisez OneLedger dans votre navigateur : ${WEB}. L'application iPhone arrivera plus tard.<br><br>Vous l'avez essayée ? Répondez à cet e-mail pour nous dire ce qui a marché ou non.` },
];
const reason =
  "You're getting this because you asked for early access on oneledger.me. To be removed from the list, reply with \"Remove me\". Pour être retiré de la liste, répondez « Retirez-moi ».";

export const html = renderEmail({ preheader, heading, blocks, reason, assetBase: EMAIL_ASSET_ORIGIN });
export const text = renderText(heading, blocks, reason);

if (import.meta.main) Deno.writeTextFileSync(Deno.args[0] ?? "early-access-email.html", html);
