#!/usr/bin/env node
// Checks the texts in paste/ against Apple's limits. Fails if one is too long or lacks a link.
//   node docs/ios-build4-submission/check-lengths.mjs           before the blanks are filled
//   node docs/ios-build4-submission/check-lengths.mjs --final   also fails on a [BLANK] left in
// Limits read on 22 December 2026 at developer.apple.com/help/app-store-connect
// (platform version information, app information, in-app purchase information).
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8").replace(/\n+$/, "");
const chars = (s) => [...s].length;
const bytes = (s) => Buffer.byteLength(s);
let failed = false;
const report = (name, size, limit, unit) => {
  const ok = size <= limit;
  if (!ok) failed = true;
  console.log(`${ok ? "ok  " : "FAIL"} ${name.padEnd(28)} ${String(size).padStart(5)} / ${limit} ${unit}`);
};
const need = (name, ok, what) => { if (!ok) { failed = true; console.log(`FAIL ${name}: ${what}`); } };

for (const lang of ["en", "fr"]) {
  const get = (f) => read(`paste/${lang}/${f}.txt`);
  report(`${lang} name`, chars(get("name")), 30, "characters");
  report(`${lang} subtitle`, chars(get("subtitle")), 30, "characters");
  report(`${lang} promotional text`, chars(get("promotional-text")), 170, "characters");
  report(`${lang} description`, chars(get("description")), 4000, "characters");
  report(`${lang} what's new`, chars(get("whats-new")), 4000, "characters");
  report(`${lang} keywords`, bytes(get("keywords")), 100, "bytes");
  const words = get("keywords").split(",");
  need(`${lang} keywords`, words.every((w) => chars(w) > 2 && w === w.trim()), "each needs three characters or more and no spaces around it");
  need(`${lang} keywords`, new Set(words).size === words.length, "a word is repeated");
  for (const page of ["terms", "privacy"]) {
    need(`${lang} description`, get("description").includes(`https://app.oneledger.me/legal/${page}`), `no ${page} link`);
  }
}

const notes = read("paste/review-notes.txt");
report("review notes", bytes(notes), 4000, "bytes");
for (const key of ["personal", "personal-plus", "business"]) {
  const note = read(`paste/product-note-${key}.txt`);
  report(`product note ${key}`, chars(note), 4000, "characters");
  need(`product note ${key}`, !/\bVIP\b/.test(note), "says VIP; the plan is called Personal Plus");
}
need("review notes", !/\bVIP\b/.test(notes), "says VIP");

const blanks = notes.match(/\[[A-Z][^\]]*\]/g) ?? [];
if (blanks.length) {
  console.log(`${blanks.length} blank(s) to fill in the review notes: ${blanks.join(" ")}`);
  if (process.argv.includes("--final")) failed = true;
}
process.exit(failed ? 1 : 0);
