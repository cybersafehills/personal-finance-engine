// Post-build QA: fails on placeholder links, fake claims, missing metadata.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
// Text the store reviewer must never meet on a page linked from the listing.
const UNFINISHED = /finali[sz]|prices are on their way|prices will be published|coming soon|\b1 January\b|data-countdown/i;
const pages = walk("dist").filter((f) => f.endsWith(".html"));
// Android can open before iPhone (ANDROID_FIRST in src/config.ts).
const androidFirst = Boolean(process.env.PUBLIC_ANDROID_PLAY_STORE_URL?.trim()) && !process.env.PUBLIC_IOS_APP_STORE_URL?.trim();
const pricingOn = process.env.PUBLIC_PRICING_ENABLED === "true";
let bad = 0;
const fail = (m) => { console.error("FAIL:", m); bad++; };
for (const f of pages) {
  const h = readFileSync(f, "utf8");
  if (/href="#launch-note"|example\.com|mailto:hello@/.test(h)) fail(`${f}: placeholder link`);
  if (/testimonial|SOC ?2|ISO ?27001|bank-grade|256-bit|trusted by/i.test(h)) fail(`${f}: unverified claim`);
  if (/no discount|12 monthly payments|twelve times the monthly/i.test(h)) fail(`${f}: annual-pricing calculation promoted as marketing copy`);
  if (/a dedicated mobile app is in development|not yet available in the app stores/i.test(h)) fail(`${f}: outdated mobile app copy`);
  // The owner's one exception: this exact sentence, while only Android is published.
  const unfinished = (androidFirst ? h.replaceAll("The iPhone app is coming soon.", "") : h).match(UNFINISHED);
  if (unfinished) fail(`${f}: unfinished or dated launch wording (${unfinished[0]})`);
  if (androidFirst && /iOS(?:,| &(?:amp;)?| and) Android|reach the App Store/.test(h)) fail(`${f}: promises the iPhone app before it is published`);
  // Prices stay off the site unless the build publishes them (as src/config.ts).
  if (!pricingOn && /\$\d|\bRWF ?[\d,]+ ?(?:\/|a |per )(?:month|year)/i.test(h.replace(/<script[\s\S]*?<\/script>/g, ""))) fail(`${f}: a price is shown while pricing is off`);
  if (!/<title>[^<]+<\/title>/.test(h) || !/name="description"/.test(h)) fail(`${f}: missing title/description`);
  if (!/rel="canonical"/.test(h)) fail(`${f}: missing canonical`);
  for (const m of h.matchAll(/<img\b[^>]*>/g)) if (!/\balt=/.test(m[0])) fail(`${f}: img without alt`);
}
const help = readFileSync("dist/help/index.html", "utf8");
const contact = help.match(/<section id="contact"[\s\S]*?<\/section>/)?.[0] ?? "";
if (!/href="mailto:[^"]+@cybersafehills\.com"/.test(contact)) fail("help: no support email address");
// Check every public page link and fragment against the built site.
const routes = new Map(pages.map(file => [file.replace(/^dist/, "").replace(/\/index\.html$/, "/").replace(/\.html$/, "").replace(/\/$/, "") || "/", file]));
for (const file of pages) {
  const html = readFileSync(file, "utf8");
  const route = [...routes].find(([, value]) => value === file)[0];
  for (const [, raw] of html.matchAll(/href="([^"]+)"/g)) {
    if (/^(?:https?:|mailto:|tel:)/.test(raw)) continue;
    const url = new URL(raw, `https://www.oneledger.me${route}`);
    const path = url.pathname.replace(/\/$/, "") || "/";
    const target = routes.get(path);
    if (!target) {
      if (!statExists(`dist${url.pathname}`)) fail(`${file}: missing local target ${raw}`);
      continue;
    }
    if (url.hash && !readFileSync(target, "utf8").includes(`id="${decodeURIComponent(url.hash.slice(1))}"`)) {
      fail(`${file}: missing fragment ${raw}`);
    }
  }
}
function statExists(path) { try { return statSync(path).isFile(); } catch { return false; } }
console.log(`${pages.length} pages checked, ${bad} failures`);
// The cutover must keep existing mobile clients, cron jobs and shared links
// working, while sending every new account CTA to the dedicated app host.
const routing = JSON.parse(readFileSync("vercel.json", "utf8"));
if (!routing.rewrites.some((r) => r.source === "/api/:path*" && r.destination === "https://app.oneledger.me/api/:path*")) {
  fail("Missing legacy API proxy for mobile clients and scheduled jobs");
}
for (const entry of readdirSync("../web/app", { withFileTypes: true })) {
  if (!entry.isDirectory() || entry.name === "api") continue;
  for (const suffix of ["", "/:path*"]) {
    const source = `/${entry.name}${suffix}`;
    if (!routing.redirects.some((r) => r.source === source && r.destination === `https://app.oneledger.me${source}` && r.permanent === false)) {
      fail(`Missing temporary legacy app redirect: ${source}`);
    }
  }
}
for (const f of pages) {
  const h = readFileSync(f, "utf8");
  for (const m of h.matchAll(/href="([^"]+)"/g)) {
    if (/\/(login|signup)(?:[?#]|$)/.test(m[1]) && !m[1].startsWith("https://app.oneledger.me/")) {
      fail(`${f}: account link does not use app.oneledger.me`);
    }
  }
}
console.log(`Domain cutover checks complete, ${bad} total failures`);
process.exit(bad ? 1 : 0);
