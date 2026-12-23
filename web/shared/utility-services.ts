// The utilities people pay with an ID number, and which published USSD code pays
// each one. PURE (no imports): the mobile app and the server run the same rules,
// so the code a person is shown is the one the server accepts.
//
// How a code is found (docs/utility-payments-rwanda.md): same `intent`, filed
// under the right company (internet and TV only), dialable on the paying SIM's network, published.
// Exactly one must fit. None, or two, means "not available": never a guess.

export const UTILITY_SERVICES = [
  "buy_electricity",
  "pay_water",
  "pay_internet_postpaid",
  "pay_internet_prepaid",
  "pay_tv",
] as const;
export type UtilityService = (typeof UTILITY_SERVICES)[number];

export type UtilityNetwork = "mtn" | "airtel";

/** What the company calls the number, so the app can use its word for it. */
export type UtilityIdLabel = "meter" | "water" | "account" | "phone" | "decoder" | "smartcard";

export type UtilitySlot = {
  service: UtilityService;
  /** service_providers.slug */
  provider: string;
  name: string;
  idLabel: UtilityIdLabel;
};

/** The utilities the app knows by itself. It shows one once it has a code or a saved number. */
export const UTILITY_SLOTS: readonly UtilitySlot[] = [
  { service: "buy_electricity", provider: "reg", name: "Cash Power", idLabel: "meter" },
  { service: "pay_water", provider: "wasac", name: "WASAC", idLabel: "water" },
  { service: "pay_internet_postpaid", provider: "mtn-rwanda", name: "MTN", idLabel: "account" },
  { service: "pay_internet_postpaid", provider: "airtel-rwanda", name: "Airtel", idLabel: "account" },
  { service: "pay_internet_postpaid", provider: "liquid-home-rwanda", name: "Liquid Home", idLabel: "account" },
  { service: "pay_internet_prepaid", provider: "canalbox-rwanda", name: "CanalBox", idLabel: "account" },
  { service: "pay_internet_prepaid", provider: "mtn-rwanda", name: "MTN", idLabel: "phone" },
  { service: "pay_internet_prepaid", provider: "airtel-rwanda", name: "Airtel", idLabel: "phone" },
  { service: "pay_tv", provider: "canal-plus-rwanda", name: "CANAL+", idLabel: "decoder" },
  { service: "pay_tv", provider: "startimes-rwanda", name: "StarTimes", idLabel: "smartcard" },
  { service: "pay_tv", provider: "dstv-rwanda", name: "DStv", idLabel: "smartcard" },
];

export type UtilityCodeParameter = {
  key: string;
  kind: string;
  required: boolean;
  format_regex: string | null;
  min_length: number | null;
  max_length: number | null;
};

/** A service_codes row as the database returns it. */
export type UtilityCode = {
  id: string;
  intent: string | null;
  state: string;
  effective_from?: string | null;
  effective_to: string | null;
  ussd_template: string;
  accepts_parameters: boolean;
  supported_networks: string[];
  caution_text?: string | null;
  provider: { slug: string; display_name: string };
  parameters: UtilityCodeParameter[];
};

export const isUtilityService = (value: unknown): value is UtilityService =>
  (UTILITY_SERVICES as readonly unknown[]).includes(value);

const ID_KINDS = ["meter_number", "billing_id", "account_reference"];

// Electricity and water have one national supplier each, so it doesn't matter who
// their code is filed under (Cash Power's is under MTN). Internet and TV have
// several: there the code must be filed under the company being paid.
const ONE_SUPPLIER: readonly UtilityService[] = ["buy_electricity", "pay_water"];
const NETWORK_PROVIDERS = ["mtn-rwanda", "airtel-rwanda"];

const companyName = (name: string) => name.trim().toLowerCase().replace(/\s+rwanda$/, "");

/** Same slug, or a built-in company that staff added by name first, which gives it another slug ("canalbox"). */
function sameCompany(filed: UtilityCode["provider"], provider: string): boolean {
  if (filed.slug === provider) return true;
  const slot = UTILITY_SLOTS.find((s) => s.provider === provider);
  return !!slot && companyName(slot.name) === companyName(filed.display_name);
}

const filedUnder = (code: UtilityCode, service: UtilityService, provider: string): boolean =>
  ONE_SUPPLIER.includes(service) || sameCompany(code.provider, provider);

function inForce(code: UtilityCode, now: number): boolean {
  return code.state === "published" &&
    !(code.effective_from && Date.parse(code.effective_from) > now) &&
    !(code.effective_to && Date.parse(code.effective_to) <= now);
}

export type UtilityCodeUse = { idKey: string; amountKey: string | null };

/** Which placeholder takes the ID and which the amount, or null when the code can't be filled from just those two. */
export function utilityCodeUse(code: UtilityCode): UtilityCodeUse | null {
  if (!code.accepts_parameters) return null;
  const keys = [...code.ussd_template.matchAll(/\{([a-z0-9_]+)\}/gi)].map((m) => m[1].toLowerCase());
  if (new Set(keys).size !== keys.length) return null;
  if (code.parameters.some((p) => p.required && !keys.includes(p.key))) return null;
  const ids: string[] = [];
  const amounts: string[] = [];
  for (const key of keys) {
    const kind = code.parameters.find((p) => p.key === key)?.kind;
    if (kind && ID_KINDS.includes(kind)) ids.push(key);
    else if (kind === "amount") amounts.push(key);
    else return null;
  }
  if (ids.length !== 1 || amounts.length > 1) return null;
  return { idKey: ids[0], amountKey: amounts[0] ?? null };
}

export type UtilityMatch<C extends UtilityCode = UtilityCode> =
  | { kind: "found"; code: C; use: UtilityCodeUse }
  | { kind: "none" }
  | { kind: "ambiguous" };

export function matchUtilityCode<C extends UtilityCode>(
  codes: readonly C[],
  want: { service: UtilityService; provider: string; network: UtilityNetwork | null },
  now: number = Date.now(),
): UtilityMatch<C> {
  const { service, provider, network } = want;
  if (!network) return { kind: "none" };
  const hits = codes.filter((c) =>
    c.intent === service && inForce(c, now) && c.supported_networks.includes(network) &&
    filedUnder(c, service, provider)
  );
  if (hits.length > 1) return { kind: "ambiguous" };
  const use = hits[0] ? utilityCodeUse(hits[0]) : null;
  return use ? { kind: "found", code: hits[0], use } : { kind: "none" };
}

/** The networks this can be paid from today. */
export function payableNetworks(codes: readonly UtilityCode[], slot: Pick<UtilitySlot, "service" | "provider">, now?: number): UtilityNetwork[] {
  return (["mtn", "airtel"] as const).filter((network) =>
    matchUtilityCode(codes, { service: slot.service, provider: slot.provider, network }, now).kind === "found"
  );
}

/**
 * The built-in slots, plus one for any other company a code has been published
 * for, so a new company appears in the app without an app update.
 */
export function utilitySlots(codes: readonly UtilityCode[], now: number = Date.now()): UtilitySlot[] {
  const slots = [...UTILITY_SLOTS];
  for (const code of codes) {
    const service = code.intent;
    if (!isUtilityService(service) || ONE_SUPPLIER.includes(service) || !inForce(code, now) || !utilityCodeUse(code)) continue;
    const provider = code.provider.slug;
    // A code filed under the network that dials it doesn't say which TV company it pays.
    if (service === "pay_tv" && NETWORK_PROVIDERS.includes(provider)) continue;
    if (slots.some((s) => s.service === service && sameCompany(code.provider, s.provider))) continue;
    slots.push({ service, provider, name: code.provider.display_name, idLabel: "account" });
  }
  return slots;
}

const METER = /^\d{6,20}$/;
const ACCOUNT = /^[A-Za-z0-9-]{3,40}$/;

/** The number as it will be dialled, or null when it can't be one. The code's own rule is checked when it is filled in. */
export function normalizeUtilityId(service: UtilityService, input: string): string | null {
  const id = input.replace(/\s/g, "");
  return (service === "buy_electricity" ? METER : ACCOUNT).test(id) ? id : null;
}
