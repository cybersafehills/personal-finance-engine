#!/usr/bin/env node
// Checks the Google Play texts and pictures against Google's limits.
//   node oneledger-mobile/store/google-play/check-listing.mjs
// Limits read on 31 December 2026: support.google.com/googleplay/android-developer
// answers 9859152 (texts) and 9866151 (pictures).
import { readFileSync, readdirSync } from "node:fs";

const file = (path) => readFileSync(new URL(path, import.meta.url));
const text = (path) => file(path).toString("utf8").replace(/\n+$/, "");
let failed = false;
const check = (ok, what) => { if (!ok) failed = true; console.log(`${ok ? "ok  " : "FAIL"} ${what}`); };

for (const lang of ["en", "fr"]) {
  const name = text(`listing/${lang}/name.txt`);
  const short = text(`listing/${lang}/short-description.txt`);
  const full = text(`listing/${lang}/full-description.txt`);
  const later = text(`listing/${lang}/add-later-automatic-tracking.txt`);
  for (const [what, value, limit] of [["name", name, 30], ["short description", short, 80], ["full description", full, 4000], ["full description with tracking", `${full}\n\n${later}`, 4000]]) {
    check([...value].length <= limit, `${lang} ${what}: ${[...value].length} / ${limit}`);
  }
  const all = `${name}\n${short}\n${full}\n${later}`;
  check(!/iphone|ipad|apple|app store|face id|vip/i.test(all), `${lang} names nothing that is only on iPhone`);
  check(!/[$€]|\bUSD\b|\d+[.,]\d\d\b/.test(all), `${lang} shows no price`);
  check(!/\p{Extended_Pictographic}/u.test(all), `${lang} has no emoji`);
  check(!/\b(best|top|#1|free|gratuit|new|meilleur)\b/i.test(`${name} ${short}`), `${lang} name and short description avoid the words Google refuses`);
  for (const page of ["terms", "privacy"]) check(full.includes(`https://app.oneledger.me/legal/${page}`), `${lang} links to ${page}`);
}

// PNG header: width at byte 16, height at 20, colour type at 25 (2 = no alpha, 6 = alpha).
for (const [path, w, h, type] of [["banner-en", 1024, 500, 2], ["banner-fr", 1024, 500, 2], ["icon-512", 512, 512, 6]]) {
  const png = file(`graphics/${path}.png`);
  check(png.readUInt32BE(16) === w && png.readUInt32BE(20) === h && png[25] === type && png.length <= 1024 * 1024, `${path}: ${w} x ${h}, ${type === 6 ? "with" : "no"} alpha, ${Math.round(png.length / 1024)} KB`);
}
for (const lang of ["en", "fr"]) {
  const names = readdirSync(new URL(`screenshots/${lang}/`, import.meta.url)).filter((n) => n.endsWith(".png"));
  check(names.length >= 2 && names.length <= 8, `${lang} phone pictures: ${names.length} (2 to 8)`);
  const good = names.every((n) => { const png = file(`screenshots/${lang}/${n}`); return png.readUInt32BE(16) === 1080 && png.readUInt32BE(20) === 1920 && png[25] === 2 && png.length <= 8 * 1024 * 1024; });
  check(good, `${lang} phone pictures: all 1080 x 1920, no alpha, under 8 MB`);
}
process.exit(failed ? 1 : 0);
