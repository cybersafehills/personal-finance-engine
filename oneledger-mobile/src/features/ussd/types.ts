import { getMessages, lookup } from "@/i18n/messages";
import type { ParamKind } from "./capability";

export const DIRECTORY_CATEGORIES = [
  "mobile_money",
  "banking",
  "utilities",
  "government",
  "taxes",
  "health_insurance",
  "telecom",
  "merchant_payment",
  "airtime_data",
  "account_inquiry",
  "other",
] as const;

export type DirectoryCategory = (typeof DIRECTORY_CATEGORIES)[number];

/** The category's name in the chosen language; nothing for one the app doesn't know. */
export const categoryLabel = (category: DirectoryCategory): string | undefined =>
  lookup(getMessages().connect.ussd.categories, category);

export type ServiceCodeListItem = {
  id: string;
  slug: string;
  category: DirectoryCategory;
  name: string;
  template: string;
  acceptsParameters: boolean;
  state: string;
  verified: boolean;
  provider: string;
  providerSlug?: string;
  /** service_providers.kind: bank, mfi, mno, utility, government... */
  providerKind?: string;
  /** What the code does (open_menu, ekash_transfer, check_balance...). Free text: an unknown value is normal. */
  intent?: string | null;
  cautionText?: string | null;
  description?: string | null;
  effectiveTo?: string | null;
};

export type ServiceCodeParameter = {
  key: string;
  kind: ParamKind;
  label: string;
  required: boolean;
  position: number;
  formatRegex: string | null;
  formatHint: string | null;
  minLength: number | null;
  maxLength: number | null;
};

export type ServiceCodeDetail = ServiceCodeListItem & {
  /** The SIMs it can be dialled on ("mtn", "airtel"); empty means any. */
  networks: string[];
  description: string | null;
  sourceLabel: string | null;
  sourceUrl: string | null;
  riskText: string | null;
  cautionText: string | null;
  replacementSlug: string | null;
  parameters: ServiceCodeParameter[];
  steps: string[];
};
