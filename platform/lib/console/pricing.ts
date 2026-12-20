// Shape of console_pricing_catalogue() and the labels the Pricing page needs.
// Which version is current is decided by the database, not here.

export type PriceState = "current" | "scheduled" | "superseded" | "draft";

export type PriceVersion = {
  version: number;
  amount_rwf: number;
  effective_from: string;
  recorded_at: string;
  note: string | null;
  state: PriceState;
};

export type Product = {
  id: string;
  plan_code: string;
  billing_interval: string;
  versions: PriceVersion[]; // newest version first
};

const PLAN_NAMES: Record<string, string> = { personal: "Personal", vip: "Personal Plus", business: "Business" };
const INTERVAL_NAMES: Record<string, string> = { weekly: "Weekly", monthly: "Monthly", yearly: "Yearly" };

export const productName = (p: Product): string =>
  `${PLAN_NAMES[p.plan_code] ?? p.plan_code} · ${INTERVAL_NAMES[p.billing_interval] ?? p.billing_interval}`;

export const formatRwf = (amount: number): string => `RWF ${new Intl.NumberFormat("en-US").format(amount)}`;

export const currentVersion = (p: Product): PriceVersion | undefined => p.versions.find((v) => v.state === "current");

/** The most recent price that no longer applies, if the product ever changed. */
export const previousVersion = (p: Product): PriceVersion | undefined =>
  p.versions
    .filter((v) => v.state === "superseded")
    .sort((a, b) => Date.parse(b.effective_from) - Date.parse(a.effective_from) || b.version - a.version)[0];
