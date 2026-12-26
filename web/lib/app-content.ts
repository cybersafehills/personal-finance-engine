// The codes, limit and suggested amounts staff publish from App content in the
// platform console, read with app_content() - the same values the phone app
// reads. There is no copy here on purpose: a value that can't be read is null,
// and the page leaves that part out instead of showing one that may be old.
//
// Every value is checked again, because these codes end up in a person's
// dialer. Keep safeCode in step with app_code_ok in the database and with
// oneledger-mobile/src/features/app-content/content.ts.

export type AppSettings = {
  /** The eKash transfer code, with {receiver} and {amount}. */
  ekashCode: string | null;
  /** The most eKash sends in one transfer, whole RWF. */
  ekashLimit: number | null;
  /** The Airtel Money menu. */
  airtelMenu: string | null;
  /** Codes that show the balance; null = none is known. */
  balanceMtn: string | null;
  balanceAirtel: string | null;
  /** Suggested amounts, whole RWF. */
  amounts: number[];
};

export const NO_APP_SETTINGS: AppSettings = {
  ekashCode: null,
  ekashLimit: null,
  airtelMenu: null,
  balanceMtn: null,
  balanceAirtel: null,
  amounts: [],
};

/** A plain menu code holding exactly these {fields}; never one that forwards calls. */
export function safeCode(code: unknown, fields: string[] = []): code is string {
  if (
    typeof code !== "string" ||
    !/^\*\d{1,6}(\*(\d{1,6}|\{[a-z]+\}))*#$/.test(code) ||
    /^\*(002|004|03|21|33|61|62|67)[*#]/.test(code)
  ) return false;
  return [...code.matchAll(/\{([a-z]+)\}/g)].map((x) => x[1]).sort().join() ===
    [...fields].sort().join();
}

const whole = (x: unknown): x is number =>
  typeof x === "number" && Number.isSafeInteger(x) && x > 0;

/** What app_content() returned, with anything unusable left out. */
export function readAppSettings(raw: unknown): AppSettings {
  const s = (raw as { settings?: Record<string, unknown> | null } | null)?.settings;
  if (!s || typeof s !== "object") return NO_APP_SETTINGS;
  const code = (value: unknown, ...fields: string[]) => safeCode(value, fields) ? value : null;
  return {
    ekashCode: code(s.ekash_code, "receiver", "amount"),
    ekashLimit: whole(s.ekash_limit) ? s.ekash_limit : null,
    airtelMenu: code(s.airtel_menu),
    balanceMtn: code(s.balance_mtn),
    balanceAirtel: code(s.balance_airtel),
    amounts: Array.isArray(s.amounts) ? s.amounts.filter(whole) : [],
  };
}

/** The code that shows this wallet's balance on the phone, where one is published. */
export function balanceCodeFor(settings: AppSettings, provider: string): string | null {
  if (provider === "mtn_momo") return settings.balanceMtn;
  if (provider === "airtel_money") return settings.balanceAirtel;
  return null;
}

type ContentReader = {
  rpc(name: "app_content"): PromiseLike<{ data: unknown; error: { message: string } | null }>;
};

/** Never throws: a failed read leaves every value out. */
export async function loadAppSettings(supabase: ContentReader): Promise<AppSettings> {
  try {
    const { data, error } = await supabase.rpc("app_content");
    if (error) throw new Error(error.message);
    return readAppSettings(data);
  } catch (e) {
    console.error("app_content failed:", e instanceof Error ? e.message : "unknown error");
    return NO_APP_SETTINGS;
  }
}
