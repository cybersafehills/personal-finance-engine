import { createHash, randomBytes } from "node:crypto";

// Private submission links for advertisers. The secret is shown to staff once,
// when the link is made; the database keeps only its SHA-256 digest, so it
// cannot be read back later. web/lib/partners/portal.ts is the other half.

export const LINK_DAYS = [7, 30, 90] as const;
export const ADVERTISER_KINDS = ["brand", "agency", "organization", "financial_provider"] as const;

export function newLinkToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: createHash("sha256").update(token).digest("hex") };
}

/** The customer app serves the advertiser's page. PARTNER_LINK_ORIGIN is only for local work. */
export function linkUrl(token: string, origin = process.env.PARTNER_LINK_ORIGIN): string {
  return `${(origin || "https://app.oneledger.me").replace(/\/+$/, "")}/advertiser/${token}`;
}

/** A ready-to-send message; staff send it themselves from their own mailbox. */
export function linkMessage(advertiser: string, url: string, expires: string, contact?: string): string {
  return [
    `Hello${contact ? ` ${contact}` : ""},`,
    "",
    `Here is ${advertiser}'s private page for preparing ads on OneLedger:`,
    url,
    "",
    "Write your ad, add your logo and banners, then submit it. We review every ad before it can appear.",
    `The link works until ${expires}. Anyone who has it can prepare ads for ${advertiser}, so please share it only with your own team.`,
    "",
    "CyberSafeHills & Partners",
  ].join("\n");
}

/** Only an email address that cannot add extra mail headers becomes a mailto link. */
export function mailtoHref(to: string | undefined, subject: string, body: string): string {
  const address = to && /^[^\s@,;<>"?&]+@[^\s@,;<>"?&]+\.[^\s@,;<>"?&]+$/.test(to) ? to : "";
  return `mailto:${encodeURIComponent(address)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
