#!/usr/bin/env node
// Turns the owner's folder of bank / telecom / government logos into the square
// tiles both apps show (192px PNG, background baked in).
//
//   node scripts/generate-provider-logos.mjs "<Brand Assets dir>"
//
// Artwork is never recoloured, redrawn or stretched. Two things are done to it:
//   * spare margin is trimmed, so a logo is as large as its tile allows;
//   * where the only art is a long "symbol + name" lockup, the tile uses the
//     symbol alone (marked `symbol` below): the name is unreadable at 40px and
//     is always written next to the tile anyway.
// The list of brands and how they are matched: web/shared/institutions.ts.
// Requires the web app's dependencies (it borrows Playwright's Chromium).

import { copyFileSync, mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const { chromium } = createRequire(join(REPO, "web/package.json"))("@playwright/test");

const kit = process.argv[2];
if (!kit) {
  console.error('usage: generate-provider-logos.mjs "<Brand Assets dir>"');
  process.exit(1);
}

const SIZE = 192;
const WHITE = "#ffffff";
const BANKS = "01_Commercial_Banks";
const MFI = "02_Microfinance_Institutions";
const TELCO = "03_Telcos_and_Mobile_Money";
const SACCO = "04_SACCOs";
const FINTECH = "05_Other_Financial_Services";
const GOV = "06_Government_and_Public_Services";

// crop: [left, top, right, bottom] as fractions of the source art.
// fit:  how much of the tile the cropped art may fill.
// bg:   the tile. White, or the solid colour the brand's own art sits on.
const TILES = {
  "access-bank-rwanda": { src: `${BANKS}/Access_Bank_Rwanda/access_bank_rwanda_logo.png`, crop: [0.2, 0.09, 0.8, 0.845], fit: 0.8 },
  "bank-of-africa-rwanda": { src: `${BANKS}/Bank_of_Africa_Rwanda/bank_of_africa_rwanda_logo.svg`, crop: [0, 0, 70.6 / 429.6, 70.2 / 72], fit: 0.74 }, // symbol
  "bank-of-kigali": { src: `${BANKS}/Bank_of_Kigali/bank_of_kigali_logo(1).svg`, fit: 0.68 },
  "bpr-bank": { src: `${BANKS}/BPR_Bank_Rwanda/bpr_bank_rwanda_logo.svg`, crop: [0.195, 0, 0.72, 1], fit: 0.82, bg: "#80bc00" }, // symbol
  "ecobank-rwanda": { src: `${BANKS}/Ecobank_Rwanda/ecobank_rwanda_logo.jpeg`, crop: [0.06, 0.04, 0.97, 0.95] },
  "equity-bank-rwanda": { src: `${BANKS}/Equity_Bank_Rwanda/equity_bank_rwanda_logo.png`, crop: [0.11, 0.09, 0.92, 0.86], fit: 0.8 },
  "gt-bank-rwanda": { src: `${BANKS}/GT_Bank_Rwanda/gt_bank_rwanda_logo.jpeg`, crop: [0.17, 0.17, 0.83, 0.83] },
  "im-bank-rwanda": { src: `${BANKS}/IM_Bank_Rwanda/im_bank_rwanda_logo.png`, crop: [0, 0, 0.443, 1], fit: 0.82 }, // symbol
  "ncba-bank-rwanda": { src: `${BANKS}/NCBA_Bank_Rwanda/ncba_bank_rwanda_logo(1).png`, crop: [0.04, 0.04, 0.96, 0.96], fit: 0.9 },
  "ab-bank-rwanda": { src: `${MFI}/AB_Bank_Rwanda/ab_bank_rwanda_logo.jpeg`, crop: [0.112, 0.453, 0.348, 0.547], fit: 0.86 }, // symbol
  "copedu-trust": { src: `${MFI}/Copedu_Trust/copedu_trust_logo.png`, crop: [0.1025, 0.07, 0.411, 0.79], fit: 0.8 }, // symbol
  "letshego-rwanda": { src: `${MFI}/Letshego_Rwanda/letshego_rwanda_logo(1).jpeg`, crop: [0.07, 0.07, 0.93, 0.93], bg: "#211f20" },
  "lolc-unguka": { src: `${MFI}/LOLC_Rwanda_Unguka/idNH7j5u7l_logos.jpeg`, crop: [0.03, 0.03, 0.97, 0.97] },
  "airtel-rwanda": { src: `${TELCO}/Airtel_Rwanda/airtel_money_logo.jpeg`, crop: [0.05, 0.05, 0.95, 0.95] },
  airtel_money: { src: `${TELCO}/Airtel_Rwanda/id_I2EY9IM_logos.png`, fit: 0.84 },
  "mtn-rwanda": { src: `${TELCO}/MTN_Rwanda/mtn_rwanda_logo.jpeg`, crop: [0.03, 0.03, 0.97, 0.97] },
  mtn_momo: { src: `${TELCO}/MTN_Rwanda/mtn_momo_logo.jpeg`, fit: 0.9 },
  "umwalimu-sacco": { src: `${SACCO}/Umwalimu_SACCO/umwalimu_sacco_logo_logo.jpeg`, fit: 0.74 },
  "zigama-css": { src: `${SACCO}/Zigama_CSS/zigama_css_icon.png`, crop: [0.045, 0.06, 0.955, 0.965], fit: 0.9 },
  "chipper-cash": { src: `${FINTECH}/Chipper_Cash/chipper_cash_logo.svg`, crop: [0, 0, 89.6 / 405.5, 87.4 / 92], fit: 0.66 }, // symbol
  "jali-finance": { src: `${FINTECH}/Jali_Finance/jali_finance_logo_logo.png`, crop: [0.16, 0.275, 0.77, 0.725], fit: 0.86 },
  mvend: { src: `${FINTECH}/Mvend/mvend_logo.jpeg`, crop: [0.09, 0.19, 0.89, 0.99] },
  irembo: { src: `${GOV}/Irembo/irembo_icon.jpeg`, crop: [0.15, 0.15, 0.85, 0.85] },
  rra: { src: `${GOV}/Rwanda_Revenue_Authority/rra_logo.jpeg`, fit: 0.9 },
};

const MIME = { ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg" };

const webDir = join(REPO, "web/public/brand/providers");
const mobileDir = join(REPO, "oneledger-mobile/assets/providers");
mkdirSync(webDir, { recursive: true });
mkdirSync(mobileDir, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: SIZE, height: SIZE } });
for (const [key, tile] of Object.entries(TILES)) {
  const { src, crop = [0, 0, 1, 1], fit = 1, bg = WHITE } = tile;
  const data = `data:${MIME[extname(src)]};base64,${readFileSync(join(kit, src)).toString("base64")}`;
  await page.setContent(`<body style="margin:0;background:${bg}"><div id="clip" style="position:absolute;overflow:hidden"><img style="position:absolute;max-width:none"></div>`);
  await page.evaluate(async ({ data, crop: [l, t, r, b], fit, SIZE }) => {
    const img = document.querySelector("img");
    img.src = data;
    await img.decode();
    const { naturalWidth: w, naturalHeight: h } = img;
    const cw = (r - l) * w;
    const ch = (b - t) * h;
    const k = (SIZE * fit) / Math.max(cw, ch); // one scale for both axes: never stretched
    const clip = document.getElementById("clip").style;
    clip.width = `${cw * k}px`;
    clip.height = `${ch * k}px`;
    clip.left = `${(SIZE - cw * k) / 2}px`;
    clip.top = `${(SIZE - ch * k) / 2}px`;
    img.style.width = `${w * k}px`;
    img.style.height = `${h * k}px`;
    img.style.left = `${-l * w * k}px`;
    img.style.top = `${-t * h * k}px`;
  }, { data, crop, fit, SIZE });
  const out = join(webDir, `${key}.png`);
  await page.screenshot({ path: out });
  copyFileSync(out, join(mobileDir, `${key}.png`));
}
await browser.close();
console.log(`${Object.keys(TILES).length} tiles written to web/public/brand/providers and oneledger-mobile/assets/providers`);
