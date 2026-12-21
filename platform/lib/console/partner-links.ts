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

const origin = (from = process.env.PARTNER_LINK_ORIGIN) => (from || "https://app.oneledger.me").replace(/\/+$/, "");

/** The customer app serves the advertiser's page. PARTNER_LINK_ORIGIN is only for local work. */
export function linkUrl(token: string, from?: string): string {
  return `${origin(from)}/advertiser/${token}`;
}

export const EMAIL = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;
const EMAIL_PROBLEM: Record<string, string> = {
  invalid_email: "Enter one valid email address.",
  link_unavailable: "This link has expired or was withdrawn. Create a new one.",
  too_many_emails: "This link has been emailed 5 times. Create a new one to send again.",
  not_authorized: "You are not allowed to send this. Sign in again, then retry.",
};

/** Asks the customer app to email the link: only that app can send mail. Null means sent; otherwise, what went wrong. */
export async function emailLink(accessToken: string | undefined, token: string, to: string, send: typeof fetch = fetch): Promise<string | null> {
  if (!EMAIL.test(to)) return EMAIL_PROBLEM.invalid_email;
  const failed = "The email was not sent. Copy the link and send it yourself, or try again.";
  try {
    const response = await send(`${origin()}/api/partner-links/email`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${accessToken ?? ""}` },
      body: JSON.stringify({ token, to }),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    if (response.ok) return null;
    const { error } = await response.json() as { error?: string };
    return EMAIL_PROBLEM[error ?? ""] ?? failed;
  } catch {
    return failed;
  }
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

