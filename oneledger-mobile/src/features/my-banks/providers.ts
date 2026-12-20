import { liveTable } from "@/features/spaces/live-words";
import type { ServiceCodeListItem } from "@/features/ussd/types";
import { getMessages } from "@/i18n/messages";

// "My Banks": the USSD directory turned around, starting from the bank or wallet
// you are paying with. Pure: everything comes from the published directory, so a
// function staff add there appears here without an app release.

export type BankKind = "bank" | "mfi" | "mno";
export type BankProvider = { slug: string; name: string; kind: BankKind; functions: ServiceCodeListItem[] };

export const BANK_KINDS: BankKind[] = ["bank", "mfi", "mno"];
/** Read when used, so the titles follow the chosen language. */
export const KIND_TITLES: Record<BankKind, string> = liveTable(BANK_KINDS, (w, kind) => w.banks.kind[kind]);

/** Names people use that the directory's own names don't contain. */
const ALIASES: Record<string, string> = {
  "bank-of-kigali": "BK",
  "bank-of-africa-rwanda": "BOA",
  "mtn-rwanda": "MoMo",
};

const FUNCTION_ORDER = ["open_menu", "ekash_transfer"];
const rank = (code: ServiceCodeListItem) => {
  const i = FUNCTION_ORDER.indexOf(code.intent ?? "");
  return i === -1 ? FUNCTION_ORDER.length : i;
};

/** Banks and wallets with at least one usable code, by name; each one's main menu first, then eKash, then the rest. */
export function bankProviders(codes: readonly ServiceCodeListItem[]): BankProvider[] {
  const bySlug = new Map<string, BankProvider>();
  for (const code of codes) {
    const kind = BANK_KINDS.find((k) => k === code.providerKind);
    if (!kind || !code.providerSlug || code.state !== "published") continue;
    const provider = bySlug.get(code.providerSlug) ?? { slug: code.providerSlug, name: code.provider, kind, functions: [] };
    provider.functions.push(code);
    bySlug.set(code.providerSlug, provider);
  }
  const providers = [...bySlug.values()];
  for (const p of providers) {
    p.functions.sort((a, b) => rank(a) - rank(b) || Number(b.acceptsParameters) - Number(a.acceptsParameters) || a.name.localeCompare(b.name));
  }
  return providers.sort((a, b) => a.name.localeCompare(b.name));
}

export function searchProviders(providers: readonly BankProvider[], query: string): BankProvider[] {
  const term = query.trim().toLocaleLowerCase();
  if (!term) return [...providers];
  return providers.filter((p) =>
    [p.name, ALIASES[p.slug] ?? "", ...p.functions.map((f) => f.template)].some((s) => s.toLocaleLowerCase().includes(term)),
  );
}

export const hasMainMenu = (provider: BankProvider) => provider.functions.some((f) => f.intent === "open_menu");

/** Codes needing a number or an amount are filled in on the code's own page first. */
export const needsDetails = (code: ServiceCodeListItem) => code.acceptsParameters || code.template.includes("{");

export function functionLabel(code: ServiceCodeListItem, provider: BankProvider): string {
  const words = getMessages().spaces.banks;
  if (code.intent === "open_menu") return words.openMenu(provider.name);
  if (code.intent === "ekash_transfer") {
    // MTN has both: one that takes the receiver and amount, and the bare eKash menu.
    const alsoFilled = !needsDetails(code) && provider.functions.some((f) => f.intent === "ekash_transfer" && needsDetails(f));
    return alsoFilled ? words.openEkash : words.sendEkash;
  }
  return code.name;
}
