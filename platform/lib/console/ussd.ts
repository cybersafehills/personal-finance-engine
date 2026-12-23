// USSD codes: labels, the live checks shown while typing, and the bulk paste
// reader. Pure. The database repeats every check before a code reaches a phone
// (service_code_assert_publishable), so nothing here is a security boundary.
//
// The lists below match the database. Do not add values to CATEGORIES, FIELD_KINDS
// or NETWORKS: phones already installed only understand these.

export const CATEGORIES: Record<string, string> = {
  mobile_money: "Mobile Money", banking: "Banking", utilities: "Utilities", government: "Government services",
  taxes: "Taxes", health_insurance: "Health & insurance", telecom: "Telecom services",
  merchant_payment: "Merchant payments", airtime_data: "Airtime & data", account_inquiry: "Account inquiries", other: "Other",
};
export const PROVIDER_KINDS: Record<string, string> = {
  bank: "Bank", mno: "Mobile network", mfi: "Microfinance or SACCO", utility: "Utility", telecom: "Internet or telecom",
  government: "Government", aggregator: "Payment aggregator", other: "Other",
};
const KIND_CATEGORY: Record<string, string> = {
  bank: "banking", mno: "mobile_money", mfi: "banking", utility: "utilities", telecom: "telecom", government: "government",
};
export const NETWORKS: Record<string, string> = { mtn: "MTN", airtel: "Airtel" };
export const STATES: Record<string, { label: string; tone: "positive" | "attention" | "neutral" | "danger" }> = {
  published: { label: "Live", tone: "positive" }, draft: { label: "Draft", tone: "neutral" },
  pending_review: { label: "Waiting for review", tone: "attention" }, temporarily_unavailable: { label: "Paused", tone: "attention" },
  deprecated: { label: "Replaced", tone: "neutral" }, archived: { label: "Removed", tone: "danger" },
};

/** What the code does. The app finds payment codes by these, so the values are a contract with it. */
export const PURPOSES: { value: string; label: string; bill?: boolean; pay?: boolean }[] = [
  { value: "", label: "Something else" },
  { value: "open_menu", label: "Open the main menu" },
  { value: "check_balance", label: "Check a balance" },
  { value: "send_money", label: "Send money", pay: true },
  { value: "ekash_transfer", label: "Send with eKash" },
  { value: "merchant_payment", label: "Pay a merchant", pay: true },
  { value: "buy_airtime", label: "Buy airtime for yourself" },
  { value: "buy_airtime_other", label: "Buy airtime for someone else" },
  { value: "buy_electricity", label: "Buy electricity (Cash Power)", bill: true, pay: true },
  { value: "pay_water", label: "Pay water", bill: true, pay: true },
  { value: "pay_internet_postpaid", label: "Pay postpaid internet", bill: true, pay: true },
  { value: "pay_internet_prepaid", label: "Buy prepaid internet", bill: true, pay: true },
  { value: "pay_tv", label: "Pay TV", bill: true, pay: true },
];
export const purposeLabel = (value: string | null | undefined) => PURPOSES.find((p) => p.value === (value ?? ""))?.label ?? value ?? "";

export const FIELD_KINDS: Record<string, { label: string; sample: string; hint: string; regex: string }> = {
  phone: { label: "Phone number", sample: "0781234567", hint: "A mobile number, e.g. 0781234567", regex: "^07[2389][0-9]{7}$" },
  amount: { label: "Amount", sample: "5000", hint: "Whole RWF amount, no decimals", regex: "^[1-9][0-9]{1,6}$" },
  meter_number: { label: "Meter number", sample: "01234567890", hint: "The number on your meter", regex: "^[0-9]{6,20}$" },
  billing_id: { label: "Bill number", sample: "100200300", hint: "The number on your bill", regex: "" },
  account_reference: { label: "Customer or account number", sample: "100200300", hint: "Your customer number with this company", regex: "" },
  merchant_code: { label: "Merchant code", sample: "123456", hint: "The merchant's MoMo code", regex: "^[0-9]{3,12}$" },
  national_id: { label: "National ID", sample: "1199080012345678", hint: "16 digits", regex: "^[0-9]{16}$" },
  reference: { label: "Reference", sample: "123", hint: "", regex: "" },
  text: { label: "Text", sample: "123", hint: "", regex: "" },
};
const BILL_KINDS = ["meter_number", "billing_id", "account_reference"];
/** The usual word for a field and what it means. */
const KNOWN_KEYS: Record<string, string> = {
  phone: "phone", receiver: "phone", number: "phone", amount: "amount", meter: "meter_number", bill: "billing_id", invoice: "billing_id",
  account: "account_reference", customer: "account_reference", merchant: "merchant_code", id: "national_id", reference: "reference",
};

export type Field = { key: string; label_en: string; kind: string; format_regex: string; format_hint_en: string };
export type ConsoleProvider = { id: string; slug: string; name: string; kind: string; networks: string[]; status: string; live: number; total: number };
export type ConsoleCode = {
  id: string; slug: string; name: string; code: string; category: string; intent: string | null; networks: string[]; state: string;
  provider: string; provider_name: string; verified_at: string | null; review_due_at: string | null; updated_at: string; open_reports: number;
};
export type Directory = { providers: ConsoleProvider[]; codes: ConsoleCode[] };
export type CodeDetail = {
  id: string; slug: string; provider_id: string; provider: string; provider_name: string; category: string; intent: string | null; state: string; version: number;
  display_name_en: string; display_name_rw: string | null; description_en: string | null; description_rw: string | null; ussd_template: string;
  supported_networks: string[]; official_source_url: string | null; official_source_label: string | null; caution_text: string | null; risk_text: string | null;
  verified_at: string | null; review_due_at: string | null; updated_at: string;
  parameters: (Omit<Field, "format_regex" | "format_hint_en"> & Record<string, unknown> & { format_regex: string | null; format_hint_en: string | null })[];
  steps: { instruction_en: string; instruction_rw: string | null }[];
  reports: { type: string; details: string | null; created_at: string }[];
  history: { version: number; code: string; state: string; reason: string | null; at: string }[];
};

export function slugify(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/, "");
}
/** "MTN Rwanda" + "MTN - buy data" becomes mtn-rwanda-buy-data, not mtn-rwanda-mtn-buy-data. */
export function suggestReference(providerSlug: string, name: string): string {
  const base = slugify(name), first = providerSlug.split("-")[0];
  const rest = base.startsWith(`${providerSlug}-`) ? base.slice(providerSlug.length + 1) : base.startsWith(`${first}-`) ? base.slice(first.length + 1) : base;
  return [providerSlug, rest].filter(Boolean).join("-").slice(0, 80).replace(/-+$/, "");
}

/** Codes get pasted with spaces, and with {Meter Number} style fields. */
export function tidyCode(text: string): string {
  return text.trim().replace(/\{([^{}]*)\}/g, (_, key: string) => `{${key.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "")}}`).replace(/\s+/g, "");
}
export function placeholders(code: string): string[] {
  return [...new Set([...code.matchAll(/\{([a-z0-9_]+)\}/g)].map((m) => m[1]))];
}

export function newField(key: string): Field {
  const kind = KNOWN_KEYS[key] ?? KNOWN_KEYS[key.split("_")[0]] ?? "text";
  const words = key.replace(/_/g, " ");
  const label = KNOWN_KEYS[key] ? FIELD_KINDS[kind].label : words.charAt(0).toUpperCase() + words.slice(1);
  return { key, label_en: kind === "amount" ? "Amount (RWF)" : label, kind, format_regex: FIELD_KINDS[kind].regex, format_hint_en: FIELD_KINDS[kind].hint };
}
/** One field per placeholder, keeping what was already filled in. */
export function fieldsFor(code: string, current: Field[]): Field[] {
  return placeholders(code).map((key) => current.find((f) => f.key === key) ?? newField(key));
}

export type Draft = { code: string; intent: string; networks: string[]; providerKind?: string; fields: Field[] };
/** The first thing that would stop this code from going live, or null. Mirrors the database. */
export function codeProblem(d: Draft): string | null {
  if (!d.code) return "Enter the code, for example *182#.";
  if (!d.code.startsWith("*")) return "A code starts with *.";
  if (!d.code.endsWith("#")) return "A code ends with #.";
  if (!/^\*[0-9]{1,6}(\*([0-9]+|\{[a-z][a-z0-9_]{0,30}\}))*#$/.test(d.code)) return "Use digits and {fields} separated by single stars, for example *182*1*1*{phone}*{amount}#.";
  if (/^\*(002|004|03|21|33|61|62|67)[*#]/.test(d.code)) return "This looks like a call forwarding or barring code, which is not allowed.";
  if (/[0-9]{9}/.test(d.code)) return "This code has a phone or account number written in it. Use a {field} instead, so each person enters their own.";
  if (d.fields.some((f) => !f.label_en.trim())) return "Give every field a label.";
  if (d.fields.some((f) => /\b(pin|otp|password|passcode|cvv|secret)\b/i.test(`${f.key.replace(/_/g, " ")} ${f.label_en}`))) return "OneLedger never asks for a PIN or password. Remove that field; the phone asks for it.";
  const purpose = PURPOSES.find((p) => p.value === d.intent);
  if (purpose?.pay && d.networks.length === 0) return "Choose the network this payment code works on.";
  if (purpose?.bill && d.fields.filter((f) => BILL_KINDS.includes(f.kind)).length !== 1) return "This needs exactly one field for the customer's number, such as {meter} or {account}.";
  if (purpose?.bill && (d.fields.some((f) => !BILL_KINDS.includes(f.kind) && f.kind !== "amount") || d.fields.filter((f) => f.kind === "amount").length > 1 || (d.code.match(/\{/g) ?? []).length > d.fields.length)) return "A bill code can only ask for the customer's number and one amount, each once.";
  if (d.intent === "pay_tv" && d.providerKind === "mno") return "Choose the TV company as the provider, not the mobile network.";
  return null;
}
export function sampleCode(code: string, fields: Field[]): string {
  return code.replace(/\{([a-z0-9_]+)\}/g, (_, key: string) => FIELD_KINDS[fields.find((f) => f.key === key)?.kind ?? "text"]?.sample ?? "123");
}

// --- Bulk paste -------------------------------------------------------------

export const COLUMNS = ["provider", "name", "code", "purpose", "networks", "category", "description", "caution", "source", "provider type", "reference"] as const;
const ALIASES: Record<string, (typeof COLUMNS)[number]> = {
  bank: "provider", company: "provider", service: "name", "service name": "name", action: "name", ussd: "code", "ussd code": "code",
  "used for": "purpose", network: "networks", notes: "caution", warning: "caution", "source link": "source", "official source": "source",
  type: "provider type", kind: "provider type", slug: "reference",
};
export const TEMPLATE_CSV = [
  COLUMNS.join(","),
  "Example Bank,Check balance,*123*1#,Check a balance,MTN; Airtel,Banking,Shows your account balance.,,https://example.com,Bank,",
  "Example Net,Pay postpaid internet,*123*2*{account}*{amount}#,Pay postpaid internet,MTN,Utilities,Pays your monthly bill.,Check the customer name before you confirm.,,Internet or telecom,",
].join("\r\n");

/** Rows of a CSV file, or of cells copied from a spreadsheet (tabs). Quoted cells may hold commas and line breaks. */
export function readTable(text: string): string[][] {
  const input = text.replace(/^\uFEFF/, "");
  const head = input.split(/\r?\n/, 1)[0] ?? "";
  const sep = head.includes("\t") ? "\t" : head.split(";").length > head.split(",").length ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  const endRow = () => { row.push(cell); if (row.some((c) => c.trim())) rows.push(row.map((c) => c.trim())); row = []; cell = ""; };
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (input[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === sep) { row.push(cell); cell = ""; }
    else if (c === "\n") endRow();
    else if (c !== "\r") cell += c;
  }
  endRow();
  return rows;
}

const pick = (list: Record<string, string>, text: string) => {
  const t = text.trim().toLowerCase();
  return Object.keys(list).find((k) => k === t || k.replace(/_/g, " ") === t || list[k].toLowerCase() === t);
};
export type ImportRow = Record<string, unknown> & { slug: string; provider: string; display_name_en: string; ussd_template: string };
export type ImportLine = { line: number; provider: string; name: string; code: string; status: "new" | "change" | "same" | "error"; note: string | null };
export type ImportPlan = { error: string | null; lines: ImportLine[]; rows: ImportRow[]; live: number };

/** Reads pasted rows against what is already there. Known codes only change in the columns that were given. */
export function planImport(text: string, dir: Directory): ImportPlan {
  const fail = (error: string): ImportPlan => ({ error, lines: [], rows: [], live: 0 });
  const [header, ...body] = readTable(text);
  if (!header) return fail("Paste some rows first.");
  const columns: string[] = header.map((h) => { const t = h.toLowerCase().replace(/[_*]+/g, " ").trim(); return ALIASES[t] ?? t; });
  const missing = ["provider", "name", "code"].filter((c) => !columns.includes(c));
  if (missing.length) return fail(`The first row must name the columns. Missing: ${missing.join(", ")}.`);
  const unknown = columns.filter((c) => c && !(COLUMNS as readonly string[]).includes(c));
  if (unknown.length) return fail(`These columns are not known: ${unknown.join(", ")}.`);
  if (new Set(columns.filter(Boolean)).size !== columns.filter(Boolean).length) return fail("Two columns have the same meaning. Keep one of them.");
  if (!body.length) return fail("There are no rows under the column names.");
  if (body.length > 500) return fail(`That is ${body.length} rows. Add up to 500 at a time.`);

  const seen = new Map<string, number>(), rows: ImportRow[] = [];
  let live = 0;
  const lines = body.map((cells, i): ImportLine => {
    const get = (c: (typeof COLUMNS)[number]) => cells[columns.indexOf(c)]?.trim() ?? "";
    const line = i + 2, name = get("name"), code = tidyCode(get("code"));
    const wanted = get("provider");
    const bad = (note: string): ImportLine => ({ line, provider: wanted, name, code, status: "error", note });
    if (!wanted) return bad("The provider is missing.");
    if (!name) return bad("The name is missing.");
    if (cells.length > columns.length && cells.slice(columns.length).some(Boolean)) return bad("This row has more cells than there are columns. Put text that contains commas in quotes.");
    const known = dir.providers.find((p) => p.slug === wanted.toLowerCase() || p.name.toLowerCase() === wanted.toLowerCase());
    const kind = known?.kind ?? pick(PROVIDER_KINDS, get("provider type"));
    if (!kind) return bad(get("provider type") ? `"${get("provider type")}" is not a provider type.` : `${wanted} is new. Add a "provider type" column, for example Bank.`);
    const providerSlug = known?.slug ?? slugify(wanted);
    const slug = get("reference") ? slugify(get("reference")) : suggestReference(providerSlug, name);
    if (!providerSlug || !slug) return bad("Use letters or numbers in the provider and name.");
    if (seen.has(slug)) return bad(`Same provider and name as row ${seen.get(slug)}.`);
    seen.set(slug, line);
    const old = dir.codes.find((c) => c.slug === slug);
    if (old?.state === "archived") return bad("This code was removed. Give the new one a different name or reference.");
    if (old && old.provider !== providerSlug) return bad(`The reference ${slug} already belongs to ${old.provider_name}.`);

    const purposeText = get("purpose").toLowerCase();
    const purpose = PURPOSES.find((p) => p.value === purposeText || p.label.toLowerCase() === purposeText);
    if (purposeText && !purpose) return bad(`"${get("purpose")}" is not in the "used for" list.`);
    const category = pick(CATEGORIES, get("category"));
    if (get("category") && !category) return bad(`"${get("category")}" is not a category.`);
    const parts = get("networks").toLowerCase() === "both" ? ["mtn", "airtel"] : get("networks").split(/[;,/&+]|\band\b/i).map((n) => n.trim().toLowerCase().replace(/ rwanda$/, "")).filter(Boolean);
    const strange = parts.find((n) => !(n in NETWORKS));
    if (strange) return bad(`"${strange}" is not a network. Use MTN, Airtel or both.`);
    if (get("source") && !/^https?:\/\/\S+$/i.test(get("source"))) return bad("The source must be a web address starting with https://.");

    const intent = purpose?.value ?? old?.intent ?? "";
    const networks = parts.length ? [...new Set(parts)] : old?.networks ?? known?.networks ?? [];
    const problem = codeProblem({ code, intent, networks, providerKind: kind, fields: fieldsFor(code, []) });
    // A known code may have field types chosen by hand, which this check cannot see.
    if (problem && !(old && old.code === code)) return bad(problem);

    const row: ImportRow = { slug, provider: known?.slug ?? wanted, display_name_en: name, ussd_template: code };
    if (!known) Object.assign(row, { provider_slug: providerSlug, provider_kind: kind });
    if (!old || purposeText) row.intent = intent;
    if (!old || parts.length) row.supported_networks = networks;
    if (!old || category) row.category = category ?? (purpose?.bill ? "utilities" : KIND_CATEGORY[kind] ?? "other");
    if (get("description")) row.description_en = get("description");
    if (get("caution")) row.caution_text = get("caution");
    if (get("source")) row.official_source_url = get("source");
    // Field labels set by hand survive as long as the code still has the same fields.
    if (!old || placeholders(old.code).join() !== placeholders(code).join()) row.parameters = toParameters(fieldsFor(code, []));
    rows.push(row);
    if (old?.state === "published") live++;

    const twin = dir.codes.find((c) => c.code === code && c.slug !== slug && c.state !== "archived");
    return {
      line, provider: known?.name ?? wanted, name, code, status: old ? "change" : "new",
      note: old && old.code !== code ? `Changes ${old.code}` : twin ? `Same code as ${twin.provider_name}: ${twin.name}` : known ? null : "New provider",
    };
  });
  return { error: null, lines, rows, live };
}

export function toParameters(fields: Field[]) {
  return fields.map((f, position) => ({ ...f, label_en: f.label_en.trim(), format_hint_en: f.format_hint_en.trim(), required: true, position }));
}

// --- The form ---------------------------------------------------------------

export type Values = {
  provider_id: string; name: string; name_rw: string; slug: string; code: string; intent: string; category: string; networks: string[];
  description: string; description_rw: string; caution: string; risk: string; source_url: string; source_label: string; review_due: string;
  steps: { instruction_en: string; instruction_rw: string }[]; fields: Field[]; reason: string;
};
export const EMPTY: Values = {
  provider_id: "", name: "", name_rw: "", slug: "", code: "", intent: "", category: "", networks: [], description: "", description_rw: "", caution: "", risk: "",
  source_url: "", source_label: "", review_due: "", steps: [], fields: [], reason: "",
};
export function fromDetail(c: CodeDetail): Values {
  return {
    provider_id: c.provider_id, name: c.display_name_en, name_rw: c.display_name_rw ?? "", slug: c.slug, code: c.ussd_template, intent: c.intent ?? "",
    category: c.category, networks: c.supported_networks, description: c.description_en ?? "", description_rw: c.description_rw ?? "", caution: c.caution_text ?? "", risk: c.risk_text ?? "",
    source_url: c.official_source_url ?? "", source_label: c.official_source_label ?? "", review_due: c.review_due_at?.slice(0, 10) ?? "",
    steps: c.steps.map((s) => ({ instruction_en: s.instruction_en, instruction_rw: s.instruction_rw ?? "" })),
    // Spread first: length limits and Kinyarwanda labels set elsewhere are kept.
    fields: c.parameters.map((p) => ({ ...p, format_regex: p.format_regex ?? "", format_hint_en: p.format_hint_en ?? "" })), reason: "",
  };
}
export const defaultCategory = (kind: string | undefined, intent: string) =>
  PURPOSES.find((p) => p.value === intent)?.bill ? "utilities" : KIND_CATEGORY[kind ?? ""] ?? "other";

/** What the save RPC takes, or the first thing to fix. Values come from the browser, so nothing is trusted. */
export function toPayload(raw: unknown, id: string | null, version: number | null): { ok: true; payload: Record<string, unknown> } | { ok: false; error: string } {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const s = (k: string, max: number) => (typeof r[k] === "string" ? (r[k] as string).trim().slice(0, max) : "");
  const list = (k: string) => (Array.isArray(r[k]) ? (r[k] as unknown[]) : []);
  const no = (error: string) => ({ ok: false as const, error });
  const code = tidyCode(s("code", 160)), intent = s("intent", 60), networks = list("networks").filter((n): n is string => typeof n === "string" && n in NETWORKS);
  const given = list("fields").filter((f): f is Field => !!f && typeof f === "object" && typeof (f as Field).key === "string" && typeof (f as Field).label_en === "string" && (f as Field).kind in FIELD_KINDS)
    .map((f) => ({ ...f, format_regex: String(f.format_regex ?? ""), format_hint_en: String(f.format_hint_en ?? "") }));
  const fields = fieldsFor(code, given);
  if (!s("provider_id", 36)) return no("Choose a provider.");
  if (!s("name", 100)) return no("Enter a name.");
  const problem = codeProblem({ code, intent, networks, fields });
  if (problem) return no(problem);
  if (!id && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(s("slug", 80))) return no("The reference may only have small letters, numbers and dashes.");
  if (!(s("category", 40) in CATEGORIES)) return no("Choose a category.");
  if (s("source_url", 500) && !/^https?:\/\/\S+$/i.test(s("source_url", 500))) return no("The source must be a web address starting with https://.");
  if (s("review_due", 10) && Number.isNaN(Date.parse(s("review_due", 10)))) return no("The review date is not valid.");
  for (const f of fields) { try { new RegExp(f.format_regex); } catch { return no(`The stored format for ${f.label_en} is not valid. Choose its type again.`); } }
  const steps = list("steps").map((x) => (x ?? {}) as Record<string, unknown>)
    .map((x) => ({ instruction_en: String(x.instruction_en ?? "").trim().slice(0, 300), instruction_rw: String(x.instruction_rw ?? "").trim().slice(0, 300) }))
    .filter((x) => x.instruction_en).slice(0, 12).map((x, position) => ({ ...x, position }));
  return {
    ok: true,
    payload: {
      ...(id ? { id, expected_version: version } : { slug: s("slug", 80) }),
      provider_id: s("provider_id", 36), display_name_en: s("name", 100), display_name_rw: s("name_rw", 100), ussd_template: code, intent, category: s("category", 40),
      supported_networks: networks, description_en: s("description", 500), description_rw: s("description_rw", 500), caution_text: s("caution", 500), risk_text: s("risk", 500),
      official_source_url: s("source_url", 500), official_source_label: s("source_label", 100), review_due_at: s("review_due", 10), change_reason: s("reason", 200),
      parameters: toParameters(fields), steps,
    },
  };
}

export function filterCodes(codes: ConsoleCode[], f: { q?: string; state?: string; provider?: string }): ConsoleCode[] {
  const words = (f.q ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  return codes.filter((c) => (f.state === "reported" ? c.open_reports > 0 : f.state ? c.state === f.state : c.state !== "archived")
    && (!f.provider || c.provider === f.provider)
    && words.every((w) => `${c.name} ${c.code} ${c.provider_name} ${c.slug} ${CATEGORIES[c.category] ?? ""} ${purposeLabel(c.intent)}`.toLowerCase().includes(w)));
}
