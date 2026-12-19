// The choices the sign-up questions offer. They mirror the web app's lists
// (web/lib/profile-onboarding.ts and web/lib/timezones.ts), because the same database
// functions accept only these values. The labels here are English; screens show them in the
// current language with the *Options helpers at the end.
import { lookup, LOCALE_FLAGS, LOCALE_NAMES, PICKER_LOCALES, type Locale, type Messages } from "@/i18n";

export const COUNTRIES = [
  { value: "RW", label: "Rwanda", currency: "RWF", timezone: "Africa/Kigali" },
  { value: "KE", label: "Kenya", currency: "KES", timezone: "Africa/Nairobi" },
  { value: "UG", label: "Uganda", currency: "UGX", timezone: "Africa/Kampala" },
  { value: "TZ", label: "Tanzania", currency: "TZS", timezone: "Africa/Dar_es_Salaam" },
  { value: "BI", label: "Burundi", currency: "BIF", timezone: "Africa/Bujumbura" },
  { value: "CD", label: "DR Congo", currency: "CDF", timezone: "Africa/Lubumbashi" },
  { value: "ZA", label: "South Africa", currency: "ZAR", timezone: "Africa/Johannesburg" },
  { value: "GB", label: "United Kingdom", currency: "GBP", timezone: "Europe/London" },
  { value: "US", label: "United States", currency: "USD", timezone: "America/New_York" },
  { value: "FR", label: "France", currency: "EUR", timezone: "Europe/Paris" },
] as const;

export const CURRENCIES = ["RWF", "USD", "EUR", "GBP", "KES", "UGX", "TZS", "BIF", "CDF", "ZAR"] as const;

/** The languages a person can pick: each named in its own language. Kinyarwanda joins via PICKER_LOCALES. */
export const LOCALES: readonly { value: Locale; label: string; mark: string }[] = PICKER_LOCALES.map((value) => ({ value, label: LOCALE_NAMES[value], mark: LOCALE_FLAGS[value] }));

export const TIMEZONES: readonly { value: string; label: string }[] = [
  { value: "Africa/Kigali", label: "Kigali (Rwanda)" },
  { value: "Africa/Nairobi", label: "Nairobi (East Africa)" },
  { value: "Africa/Kampala", label: "Kampala (Uganda)" },
  { value: "Africa/Dar_es_Salaam", label: "Dar es Salaam (Tanzania)" },
  { value: "Africa/Bujumbura", label: "Bujumbura (Burundi)" },
  { value: "Africa/Lubumbashi", label: "Lubumbashi (DR Congo)" },
  { value: "Africa/Lagos", label: "Lagos (West Africa)" },
  { value: "Africa/Johannesburg", label: "Johannesburg (South Africa)" },
  { value: "Africa/Cairo", label: "Cairo (Egypt)" },
  { value: "Europe/London", label: "London" },
  { value: "Europe/Paris", label: "Paris / Berlin / Madrid" },
  { value: "America/New_York", label: "New York (Eastern)" },
  { value: "America/Chicago", label: "Chicago (Central)" },
  { value: "America/Denver", label: "Denver (Mountain)" },
  { value: "America/Los_Angeles", label: "Los Angeles (Pacific)" },
  { value: "America/Sao_Paulo", label: "São Paulo" },
  { value: "Asia/Dubai", label: "Dubai" },
  { value: "Asia/Kolkata", label: "Mumbai / Delhi" },
  { value: "Asia/Shanghai", label: "Shanghai / Beijing" },
  { value: "Asia/Tokyo", label: "Tokyo" },
  { value: "Asia/Singapore", label: "Singapore" },
  { value: "Australia/Sydney", label: "Sydney" },
  { value: "Pacific/Auckland", label: "Auckland" },
  { value: "UTC", label: "UTC" },
];

export const INTENTS = [
  { value: "personal", label: "Personal", help: "Just my own money" },
  { value: "household", label: "Household", help: "Share with family" },
  { value: "business", label: "Business", help: "Track a shop or company" },
] as const;

export type Intent = (typeof INTENTS)[number]["value"];

const country = (code: string) => COUNTRIES.find((c) => c.value === code) ?? COUNTRIES[0];
export const currencyForCountry = (code: string): string => country(code).currency;
export const timezoneForCountry = (code: string): string => country(code).timezone;

/** The lists above, labelled in the current language (from useMessages()). */
export const countryOptions = (m: Messages) => COUNTRIES.map((c) => ({ ...c, label: lookup(m.options.countries, c.value) ?? c.label }));
export const timezoneOptions = (m: Messages) => TIMEZONES.map((z) => ({ ...z, label: lookup(m.options.timezones, z.value) ?? z.label }));
export const intentOptions = (m: Messages) => INTENTS.map((o) => {
  const words = (m.options.intents as Record<string, { label: string; help: string } | undefined>)[o.value];
  return { ...o, label: words?.label ?? o.label, help: words?.help ?? o.help };
});
