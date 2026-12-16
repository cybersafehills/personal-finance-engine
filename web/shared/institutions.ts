// The banks, telecoms and public services OneLedger has a logo for, and how a
// directory entry or a wallet is matched to one. PURE (no imports): used by the
// web app and the mobile app, so both always show the same logo for the same
// thing.
//
// Keys are `service_providers.slug` values, plus the two Mobile Money *services*
// (`mtn_momo`, `airtel_money`), which are also `accounts.provider` values. The
// artwork is one PNG per key, made by scripts/generate-provider-logos.mjs. A
// provider that is not listed here is fine: it shows its initials instead.

export type InstitutionGroup = "mobile" | "bank" | "savings" | "payments" | "government" | "other";

export const INSTITUTION_GROUPS: readonly { id: InstitutionGroup; label: string }[] = [
  { id: "mobile", label: "Mobile Money & telecoms" },
  { id: "bank", label: "Banks" },
  { id: "savings", label: "Microfinance & SACCOs" },
  { id: "payments", label: "Payments & fintech" },
  { id: "government", label: "Government services" },
  { id: "other", label: "Other" },
];

type Institution = {
  /** What people call it; also the name suggested when adding a bank wallet. */
  name: string;
  group: InstitutionGroup;
  /** Phrases that name this institution anywhere in a wallet's name. Lower case, punctuation as spaces. */
  phrases?: readonly string[];
  /** Short names trusted only when they are the wallet's whole name. */
  whole?: readonly string[];
};

const INSTITUTIONS = {
  mtn_momo: { name: "MTN MoMo", group: "mobile" },
  airtel_money: { name: "Airtel Money", group: "mobile" },
  "mtn-rwanda": { name: "MTN Rwanda", group: "mobile" },
  "airtel-rwanda": { name: "Airtel Rwanda", group: "mobile" },
  "bank-of-kigali": { name: "Bank of Kigali", group: "bank", phrases: ["bank of kigali", "bk"] },
  "bpr-bank": { name: "BPR Bank", group: "bank", phrases: ["bpr"] },
  "equity-bank-rwanda": { name: "Equity Bank", group: "bank", phrases: ["equity bank"], whole: ["equity"] },
  "im-bank-rwanda": { name: "I&M Bank", group: "bank", phrases: ["i m bank", "im bank", "i and m bank"], whole: ["i m", "im"] },
  "ecobank-rwanda": { name: "Ecobank", group: "bank", phrases: ["ecobank"] },
  "access-bank-rwanda": { name: "Access Bank", group: "bank", phrases: ["access bank"], whole: ["access"] },
  "gt-bank-rwanda": { name: "GT Bank", group: "bank", phrases: ["gt bank", "gtbank", "gtco", "guaranty trust"] },
  "bank-of-africa-rwanda": { name: "Bank of Africa", group: "bank", phrases: ["bank of africa"], whole: ["boa"] },
  "ncba-bank-rwanda": { name: "NCBA Bank", group: "bank", phrases: ["ncba"] },
  "ab-bank-rwanda": { name: "AB Bank", group: "bank", phrases: ["ab bank"] },
  "umwalimu-sacco": { name: "Umwalimu SACCO", group: "savings", phrases: ["umwalimu sacco"], whole: ["umwalimu"] },
  "zigama-css": { name: "Zigama CSS", group: "savings", phrases: ["zigama css"], whole: ["zigama"] },
  "copedu-trust": { name: "Copedu", group: "savings", phrases: ["copedu"] },
  "lolc-unguka": { name: "LOLC Unguka", group: "savings", phrases: ["lolc", "unguka"] },
  "letshego-rwanda": { name: "Letshego", group: "savings", phrases: ["letshego"] },
  "chipper-cash": { name: "Chipper Cash", group: "payments", phrases: ["chipper cash"], whole: ["chipper"] },
  mvend: { name: "Mvend", group: "payments", phrases: ["mvend"] },
  "jali-finance": { name: "Jali Finance", group: "payments", phrases: ["jali finance"] },
  irembo: { name: "Irembo", group: "government" },
  rra: { name: "Rwanda Revenue Authority", group: "government" },
} as const satisfies Record<string, Institution>;

export type InstitutionKey = keyof typeof INSTITUTIONS;
export const INSTITUTION_KEYS = Object.keys(INSTITUTIONS) as InstitutionKey[];

const isKey = (value: string): value is InstitutionKey => Object.hasOwn(INSTITUTIONS, value);
const entry = (key: InstitutionKey): Institution => INSTITUTIONS[key];

/** The logo for a provider in the directory, or null when there is none. */
export function providerLogo(slug: string | null | undefined): InstitutionKey | null {
  return slug && isKey(slug) ? slug : null;
}

// What a telecom sells under its Mobile Money brand rather than its own.
const MOBILE_MONEY_CATEGORIES: readonly string[] = ["mobile_money", "merchant_payment", "account_inquiry"];

/**
 * The logo for one service code. A telecom's Mobile Money services carry the
 * MoMo / Airtel Money logo and its airtime and data the telecom's own, which is
 * how people tell them apart on their phone.
 */
export function serviceLogo(slug: string | null | undefined, category: string): InstitutionKey | null {
  if (MOBILE_MONEY_CATEGORIES.includes(category)) {
    if (slug === "mtn-rwanda") return "mtn_momo";
    if (slug === "airtel-rwanda") return "airtel_money";
  }
  return providerLogo(slug);
}

/**
 * The logo for a wallet. Mobile Money wallets say which provider they are. A
 * bank wallet only has the name its owner typed, so its logo is shown when that
 * name plainly names exactly one institution ("Equity Bank", "BK savings"), and
 * otherwise not at all: a generic icon is better than the wrong bank.
 */
export function walletLogo(provider: string | null | undefined, name: string | null | undefined): InstitutionKey | null {
  if (provider === "mtn_momo" || provider === "airtel_money") return provider;
  if (!name || (provider !== "bank" && provider !== "card" && provider !== "other")) return null;
  const words = name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const hits = INSTITUTION_KEYS.filter((key) => {
    const { phrases = [], whole = [] } = entry(key);
    return phrases.some((p) => ` ${words} `.includes(` ${p} `)) || whole.includes(words);
  });
  return hits.length === 1 ? hits[0] : null;
}

// Names a company is paid under, as provider messages and receipts write them.
// Compared with the payee's WHOLE name (legal endings aside), so a shop called
// "Access Pharmacy" or a person called Unguka never gets a bank's logo.
const COMPANY_NAMES: Partial<Record<InstitutionKey, readonly string[]>> = {
  mtn_momo: ["mtn momo", "mtn mobile money", "momo"],
  airtel_money: ["airtel money"],
  "mtn-rwanda": ["mtn", "mtn rwandacell", "rwandacell", "mtn airtime", "airtime", "mtn data", "mtn bundle", "mtn bundles", "mtn internet"],
  "airtel-rwanda": ["airtel", "airtel airtime", "airtel data", "airtel bundle", "airtel bundles", "airtel networks"],
  "bank-of-kigali": ["bank of kigali", "bk"],
  "bpr-bank": ["bpr", "bpr bank"],
  "equity-bank-rwanda": ["equity bank"],
  "im-bank-rwanda": ["i m bank", "im bank"],
  "ecobank-rwanda": ["ecobank"],
  "access-bank-rwanda": ["access bank"],
  "gt-bank-rwanda": ["gt bank", "gtbank", "guaranty trust bank"],
  "bank-of-africa-rwanda": ["bank of africa"],
  "ncba-bank-rwanda": ["ncba", "ncba bank"],
  "ab-bank-rwanda": ["ab bank"],
  "umwalimu-sacco": ["umwalimu sacco"],
  "zigama-css": ["zigama css"],
  "copedu-trust": ["copedu", "copedu trust"],
  "lolc-unguka": ["lolc", "lolc unguka", "unguka bank"],
  "letshego-rwanda": ["letshego"],
  "chipper-cash": ["chipper cash", "chipper"],
  mvend: ["mvend"],
  "jali-finance": ["jali finance"],
  irembo: ["irembo", "irembogov", "irembo gov", "irembopay", "irembo pay"],
  rra: ["rra", "revenue authority"],
};
const COMPANY_ENDINGS = /\b(rwanda|ltd|limited|plc|company|co|sa|group)\b/g;

/**
 * The logo for a company that was paid, from its name. For business payees only:
 * a person can share a name with a bank, so never ask about a transfer to someone.
 */
export function companyLogo(name: string | null | undefined): InstitutionKey | null {
  const words = (name ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").replace(COMPANY_ENDINGS, " ").replace(/\s+/g, " ").trim();
  if (!words) return null;
  return INSTITUTION_KEYS.find((key) => COMPANY_NAMES[key]?.includes(words)) ?? null;
}

/** Banks, microfinance institutions and SACCOs to choose from when adding a bank wallet. */
export const BANK_CHOICES: readonly { key: InstitutionKey; name: string }[] = INSTITUTION_KEYS
  .filter((key) => entry(key).group === "bank" || entry(key).group === "savings")
  .map((key) => ({ key, name: entry(key).name }));

/** Up to two initials, for a provider without a logo. */
export function institutionInitials(name: string): string {
  const words = name.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w) && !/^(of|the|and|rwanda)$/i.test(w));
  return words.slice(0, 2).map((w) => w.match(/[\p{L}\p{N}]/u)![0].toUpperCase()).join("") || "?";
}

/** "Equity Bank Rwanda" -> "Equity Bank": the directory is all Rwanda, so a small tile need not repeat it. */
export function shortProviderName(name: string): string {
  return name.replace(/\s+Rwanda$/i, "");
}

/** Providers under their headings, in a fixed order; empty groups are left out. */
export function groupProviders<T>(providers: readonly T[], slugOf: (p: T) => string): { id: InstitutionGroup; label: string; providers: T[] }[] {
  const groupOf = (p: T): InstitutionGroup => {
    const slug = slugOf(p);
    return isKey(slug) ? entry(slug).group : "other";
  };
  // Within a group, the order above (most used first); anything unlisted goes last.
  const rank = (p: T) => {
    const i = INSTITUTION_KEYS.indexOf(slugOf(p) as InstitutionKey);
    return i === -1 ? INSTITUTION_KEYS.length : i;
  };
  return INSTITUTION_GROUPS
    .map((g) => ({ ...g, providers: providers.filter((p) => groupOf(p) === g.id).sort((a, b) => rank(a) - rank(b)) }))
    .filter((g) => g.providers.length > 0);
}
