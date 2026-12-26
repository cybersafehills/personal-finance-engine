import { useSyncExternalStore } from "react";

import { getLocale } from "@/i18n/store";
import { readSync, writeSync } from "@/lib/sync-kv";

import { BUNDLED } from "./bundled";

// The fees, codes, services and suggested amounts staff publish from App content in the
// platform console. The phone keeps the last copy it read, with no expiry, and starts from the
// copy built into the app. Once something was read, the published list is the whole list: a
// service taken off in the console leaves the phone too. A failed read changes nothing.
//
// Every value is checked again here, because these codes end up in the person's dialer: a code
// that could forward calls or carry a number of its own is never used.

export type Words = { en: string; fr?: string | null; rw?: string | null };
export type ContentGroup = Words & { id: string };
export type ContentService = {
  id: string;
  group: string;
  /** Who provides it, as people know it. */
  by: string;
  /** Fixed published fee, whole RWF. Absent = it varies. */
  fee?: number | null;
  /** The official page it starts on. */
  url: string;
  /** A menu code the organisation documents for this service. */
  menu?: string | null;
  name: Words;
  hint: Words;
  /** The day staff last compared it with the official source. */
  checked_on?: string | null;
};
export type ContentSettings = {
  irembo_bill_mtn: string;
  irembo_bill_airtel: string;
  bill_starts: string[];
  amounts: number[];
  /** Empty = no "check my balance" button. */
  balance_mtn: string;
  balance_airtel: string;
  airtel_menu: string;
  ekash_code: string;
  ekash_limit: number;
  groups: ContentGroup[];
};
export type AppContent = { stamp: string; settings: ContentSettings; services: ContentService[] };

/** Text in the app's language; English where there is no translation. */
export const wordsIn = (words: Words): string => words[getLocale() as keyof Words]?.trim() || words.en;

/** Same rule as app_code_ok in the database. */
export function safeCode(code: unknown, fields: string[] = []): code is string {
  if (typeof code !== "string" || !/^\*\d{1,6}(\*(\d{1,6}|\{[a-z]+\}))*#$/.test(code) || /^\*(002|004|03|21|33|61|62|67)[*#]/.test(code)) return false;
  return [...code.matchAll(/\{([a-z]+)\}/g)].map((x) => x[1]).sort().join() === [...fields].sort().join();
}
const safeUrl = (url: unknown): url is string => typeof url === "string" && /^https:\/\/([a-z0-9-]+\.)+[a-z]{2,}([/?][^\s"<>\\]*)?$/i.test(url);
const isText = (x: unknown): x is string => typeof x === "string" && x.trim().length > 0;
const isWords = (x: unknown): x is Words => !!x && typeof x === "object" && isText((x as Words).en);
const whole = (x: unknown): x is number => typeof x === "number" && Number.isSafeInteger(x) && x > 0;

/** What the server sent (or the phone kept), with anything unusable left out. null when it isn't the content at all. */
export function readContent(raw: unknown): AppContent | null {
  const r = raw as { stamp?: unknown; settings?: Partial<ContentSettings>; services?: unknown } | null;
  if (!r || typeof r !== "object" || !isText(r.stamp) || !r.settings || typeof r.settings !== "object" || !Array.isArray(r.services)) return null;
  const s = r.settings, was = BUNDLED.settings;
  const code = (key: "irembo_bill_mtn" | "irembo_bill_airtel" | "airtel_menu" | "ekash_code", ...fields: string[]) => (safeCode(s[key], fields) ? s[key] : was[key]);
  const balance = (key: "balance_mtn" | "balance_airtel") => (safeCode(s[key]) ? s[key] : "");
  const starts = Array.isArray(s.bill_starts) ? s.bill_starts.filter((x) => typeof x === "string" && /^\d{1,4}$/.test(x)) : [];
  const amounts = Array.isArray(s.amounts) ? s.amounts.filter(whole) : [];
  const groups = Array.isArray(s.groups) ? s.groups.filter((g) => isWords(g) && isText(g.id)) : [];
  return {
    stamp: r.stamp,
    settings: {
      irembo_bill_mtn: code("irembo_bill_mtn", "bill"),
      irembo_bill_airtel: code("irembo_bill_airtel", "bill"),
      ekash_code: code("ekash_code", "receiver", "amount"),
      airtel_menu: code("airtel_menu"),
      balance_mtn: balance("balance_mtn"),
      balance_airtel: balance("balance_airtel"),
      bill_starts: starts.length ? starts : was.bill_starts,
      amounts: amounts.length ? amounts : was.amounts,
      ekash_limit: whole(s.ekash_limit) ? s.ekash_limit : was.ekash_limit,
      groups: groups.length ? groups : was.groups,
    },
    services: (r.services as ContentService[]).filter((x) =>
      x && isText(x.id) && isText(x.group) && isText(x.by) && isWords(x.name) && isWords(x.hint) && safeUrl(x.url) && (x.menu == null || safeCode(x.menu)) && (x.fee == null || whole(x.fee))),
  };
}

const KEY = "ol.app-content.v1";
let current: AppContent | null = null;
const listeners = new Set<() => void>();

/** The content now, for plain functions. Screens use useAppContent. */
export function getAppContent(): AppContent {
  if (!current) {
    try {
      current = readContent(JSON.parse(readSync(KEY) ?? "null"));
    } catch {
      // A damaged copy is replaced by the next read.
    }
    current ??= BUNDLED;
  }
  return current;
}

export function useAppContent(): AppContent {
  return useSyncExternalStore((listener) => { listeners.add(listener); return () => listeners.delete(listener); }, getAppContent, getAppContent);
}

/** Keeps a newly read copy and tells every screen. */
export function keepAppContent(next: AppContent): void {
  current = next;
  writeSync(KEY, JSON.stringify(next));
  for (const listener of listeners) listener();
}

export function resetAppContentForTests(content: AppContent | null = null): void {
  current = content;
}
