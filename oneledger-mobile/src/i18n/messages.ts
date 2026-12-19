import { useMemo } from "react";

import { type Locale } from "./locales";
import en, { type Messages } from "./messages/en";
import fr from "./messages/fr";
import rw from "./messages/rw";
import { getLocale, useLocale } from "./store";

export type { Messages };

/** A catalog that may leave keys out (Kinyarwanda while it is being written). */
export type DeepPartial<T> = T extends (...args: never[]) => unknown ? T
  : T extends readonly unknown[] ? T
  : T extends object ? { [K in keyof T]?: DeepPartial<T[K]> }
  : T;

const isPlainObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** English underneath, the partial catalog on top, key by key. */
function withEnglish<T>(base: T, over: unknown): T {
  if (!isPlainObject(base) || !isPlainObject(over)) return (over ?? base) as T;
  const out: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(over)) {
    if (value === undefined) continue;
    out[key] = withEnglish((base as Record<string, unknown>)[key], value);
  }
  return out as T;
}

const CATALOGS: Record<Locale, Messages> = { en, fr, rw: withEnglish<Messages>(en, rw as DeepPartial<Messages>) };

export const messagesFor = (locale: Locale): Messages => CATALOGS[locale] ?? en;

/** The words in the current language, for code outside a screen (services, hooks' messages). */
export const getMessages = (): Messages => messagesFor(getLocale());

/** The words in the current language; the screen draws again when the language changes. */
export function useMessages(): Messages {
  const locale = useLocale();
  return useMemo(() => messagesFor(locale), [locale]);
}

/** Looks up a word by an id that may not be in the catalog (ids from shared lists or the server). */
export function lookup(table: object, id: string): string | undefined {
  const value = (table as Record<string, unknown>)[id];
  return typeof value === "string" ? value : undefined;
}
