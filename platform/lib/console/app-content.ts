// App content: the government services, codes and amounts the phone app shows.
// Labels, the checks shown while typing, and the form payloads. Pure. The
// database repeats every check before anything reaches a phone
// (app_service_assert_publishable, app_settings_assert), and so does the app,
// so nothing here is a security boundary.

export type State = "draft" | "published" | "paused" | "removed";
export const STATES: Record<State, { label: string; tone: "positive" | "attention" | "neutral" | "danger" }> = {
  published: { label: "Live", tone: "positive" }, draft: { label: "Draft", tone: "neutral" },
  paused: { label: "Paused", tone: "attention" }, removed: { label: "Removed", tone: "danger" },
};
export type Service = {
  id: string; slug: string; group_id: string; provider: string; fee: number | null; url: string; menu_code: string | null;
  name_en: string; name_fr: string | null; name_rw: string | null; hint_en: string; hint_fr: string | null; hint_rw: string | null;
  position: number; state: State; version: number; checked_on: string | null; updated_at: string;
};
export type Group = { id: string; en: string; fr: string; rw?: string };
export type Settings = {
  irembo_bill_mtn: string; irembo_bill_airtel: string; bill_starts: string[]; amounts: number[]; balance_mtn: string; balance_airtel: string;
  airtel_menu: string; ekash_code: string; ekash_limit: number; groups: Group[];
};
export type History = { version: number; state: State | null; fee: number | null; code: string | null; reason: string | null; at: string };
export type Content = { services: Service[]; settings: { content: Settings; version: number; checked_on: string | null }; history: History[] };

/** What the service form holds: text as typed. */
export type Values = {
  group_id: string; provider: string; fee: string; url: string; menu_code: string; position: string;
  name_en: string; name_fr: string; name_rw: string; hint_en: string; hint_fr: string; hint_rw: string; reason: string;
};
export const EMPTY: Values = { group_id: "", provider: "", fee: "", url: "", menu_code: "", position: "", name_en: "", name_fr: "", name_rw: "", hint_en: "", hint_fr: "", hint_rw: "", reason: "" };
export const fromService = (s: Service): Values => ({
  group_id: s.group_id, provider: s.provider, fee: s.fee === null ? "" : String(s.fee), url: s.url, menu_code: s.menu_code ?? "", position: String(s.position),
  name_en: s.name_en, name_fr: s.name_fr ?? "", name_rw: s.name_rw ?? "", hint_en: s.hint_en, hint_fr: s.hint_fr ?? "", hint_rw: s.hint_rw ?? "", reason: "",
});

/** "5 000", "5,000" and "5000 RWF" are all 5000. */
export const tidyNumber = (text: string): string => text.replace(/rwf|frw/gi, "").replace(/[\s,.\u00a0\u202f]/g, "");
export const tidyCode = (text: string): string => text.replace(/\s/g, "").toLowerCase();

/** What is wrong with a code, in words, or null. `fields` are the {names} it must contain, each once. */
export function codeProblem(code: string, fields: string[] = []): string | null {
  if (!code.startsWith("*")) return "A code starts with *.";
  if (!code.endsWith("#")) return "A code ends with #.";
  if (/^\*(002|004|03|21|33|61|62|67)[*#]/.test(code)) return "Call forwarding and barring codes are not allowed.";
  if (/[0-9]{7}/.test(code)) return "This looks like it has a phone or account number in it.";
  if (!/^\*[0-9]{1,6}(\*([0-9]{1,6}|\{[a-z]+\}))*#$/.test(code)) return "Use digits between single stars.";
  const found = [...code.matchAll(/\{([a-z]+)\}/g)].map((m) => m[1]).sort();
  if (found.join() !== [...fields].sort().join()) return fields.length ? `The code needs ${fields.map((f) => `{${f}}`).join(" and ")}, once each and nothing else to fill in.` : "This code cannot ask for anything. Remove the part in braces.";
  return null;
}
export const linkProblem = (url: string): string | null =>
  /^https:\/\/([a-z0-9-]+\.)+[a-z]{2,}([/?][^\s"<>\\]*)?$/i.test(url) ? null : "Enter the full address, starting with https://";

/** What stops this from being published, or null. Drafts may be incomplete. */
export function serviceProblem(v: Values): string | null {
  if (v.name_en.trim().length < 2 || v.hint_en.trim().length < 2) return "Write the English name and text.";
  if (v.name_fr.trim().length < 2 || v.hint_fr.trim().length < 2) return "Write the French name and text too: people who use the app in French see them.";
  if (v.provider.trim().length < 2) return "Say who provides the service.";
  if (!v.group_id) return "Choose a category.";
  if (tidyNumber(v.fee) && !/^[1-9]\d{0,7}$/.test(tidyNumber(v.fee))) return "The fee must be a whole number of francs, or empty if it varies.";
  return linkProblem(v.url.trim()) ?? (v.menu_code.trim() ? codeProblem(tidyCode(v.menu_code)) : null);
}

type Parsed<T> = { ok: true; payload: T } | { ok: false; error: string };
export function toPayload(raw: unknown, id: string | null, version: number | null, publish: boolean): Parsed<Record<string, unknown>> {
  if (!raw || typeof raw !== "object") return { ok: false, error: "The form could not be read. Reload the page and try again." };
  const v = Object.fromEntries(Object.keys(EMPTY).map((k) => [k, String((raw as Record<string, unknown>)[k] ?? "").trim()])) as Values;
  const problem = publish ? serviceProblem(v) : v.name_en.length < 2 || v.hint_en.length < 2 || v.provider.length < 2 || !v.group_id ? "A draft needs at least the English name and text, who provides it and a category." : null;
  if (problem) return { ok: false, error: problem };
  if (v.position && !/^\d{1,5}$/.test(v.position)) return { ok: false, error: "The order must be a whole number." };
  return { ok: true, payload: { ...v, fee: tidyNumber(v.fee), menu_code: tidyCode(v.menu_code), ...(id ? { id, expected_version: version } : {}) } };
}

/** The settings form: codes and numbers as typed. */
export type SettingValues = Omit<Settings, "bill_starts" | "amounts" | "ekash_limit" | "groups"> & { bill_starts: string; amounts: string; ekash_limit: string; groups: Group[] };
export const fromSettings = (s: Settings): SettingValues => ({ ...s, bill_starts: s.bill_starts.join(", "), amounts: s.amounts.join(", "), ekash_limit: String(s.ekash_limit), groups: s.groups.map((g) => ({ ...g })) });

const slugOf = (name: string) => name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40).replace(/_+$/, "") || "category";
/** Amounts are separated by commas or new lines, so a space or point inside one is allowed: "1 500, 2.000". */
const list = (text: string) => text.split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean);

export function toSettings(raw: unknown): Parsed<Settings> {
  if (!raw || typeof raw !== "object" || !Array.isArray((raw as SettingValues).groups)) return { ok: false, error: "The form could not be read. Reload the page and try again." };
  const v = raw as SettingValues;
  const code = (k: "irembo_bill_mtn" | "irembo_bill_airtel" | "balance_mtn" | "balance_airtel" | "airtel_menu" | "ekash_code") => tidyCode(String(v[k] ?? ""));
  const checks: [string, string, string[], boolean][] = [
    ["Irembo bill with MTN", code("irembo_bill_mtn"), ["bill"], true], ["Irembo bill with Airtel", code("irembo_bill_airtel"), ["bill"], true],
    ["eKash", code("ekash_code"), ["receiver", "amount"], true], ["Airtel Money menu", code("airtel_menu"), [], true],
    ["MTN balance", code("balance_mtn"), [], false], ["Airtel balance", code("balance_airtel"), [], false],
  ];
  for (const [name, value, fields, needed] of checks) {
    const problem = value || needed ? codeProblem(value, fields) : null;
    if (problem) return { ok: false, error: `${name}: ${problem}` };
  }
  const starts = list(String(v.bill_starts));
  if (!starts.length || starts.length > 6 || starts.some((x) => !/^\d{1,4}$/.test(x))) return { ok: false, error: "Bill numbers start with: enter 1 to 6 short numbers, such as 88, 87." };
  const amounts = list(String(v.amounts)).map(tidyNumber);
  if (amounts.length < 2 || amounts.length > 10 || amounts.some((x) => !/^[1-9]\d{1,6}$/.test(x)) || new Set(amounts).size !== amounts.length) return { ok: false, error: "Suggested amounts: enter 2 to 10 different amounts of at least 10 RWF, with a comma between them. Write 1500, not 1,500." };
  const limit = tidyNumber(String(v.ekash_limit));
  if (!/^[1-9]\d{2,8}$/.test(limit)) return { ok: false, error: "The eKash limit must be a whole number of francs." };
  const taken = new Set(v.groups.map((g) => g.id).filter(Boolean));
  const groups: Group[] = [];
  for (const g of v.groups) {
    const en = String(g.en ?? "").trim(), fr = String(g.fr ?? "").trim(), rw = String(g.rw ?? "").trim();
    if (en.length < 2 || fr.length < 2) return { ok: false, error: "Every category needs an English and a French name." };
    let id = g.id;
    if (!id) { const base = slugOf(en); id = base; for (let n = 2; taken.has(id); n++) id = `${base.slice(0, 36)}_${n}`; taken.add(id); }
    groups.push({ id, en, fr, ...(rw ? { rw } : {}) });
  }
  if (!groups.length) return { ok: false, error: "Keep at least one category." };
  return { ok: true, payload: { irembo_bill_mtn: checks[0][1], irembo_bill_airtel: checks[1][1], bill_starts: starts, amounts: amounts.map(Number), balance_mtn: checks[4][1], balance_airtel: checks[5][1], airtel_menu: checks[3][1], ekash_code: checks[2][1], ekash_limit: Number(limit), groups } };
}

const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
export function filterServices(services: Service[], f: { q?: string; state?: string; group?: string }): Service[] {
  const words = plain(f.q ?? "").split(/\s+/).filter(Boolean);
  return services.filter((s) => (f.state ? s.state === f.state : s.state !== "removed") && (!f.group || s.group_id === f.group) &&
    words.every((w) => plain(`${s.name_en} ${s.name_fr ?? ""} ${s.provider} ${s.menu_code ?? ""}`).includes(w)));
}
export const feeText = (fee: number | null): string => (fee === null ? "Varies" : `${fee.toLocaleString("en-US")} RWF`);
