import { defineConfig, devices } from "@playwright/test";
import { AUTH_STORAGE_STATE_PATH } from "./e2e/test-users";

// e2e/visual-regression suite for the application-shell/navigation/
// dashboard-privacy modernization (see AGENTS/CLAUDE.md task history).
//
// This suite talks to a REAL, disposable local Supabase stack
// (`supabase start`, matching supabase/config.toml) - never the linked
// production project, exactly like supabase/migrations/tests/
// run_migration_tests.sh's own "every database created here is
// disposable" rule. e2e/global-setup.ts creates a throwaway test user
// against whatever SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY point at; if
// those look production-shaped, setup refuses to run (see that file).
//
// Port 3417 matches this project's own documented local dev port (see
// supabase/config.toml's additional_redirect_urls comment and
// .env.local's SITE_URL) - not Playwright's or Next's default, so a
// developer's already-running `next dev` on the usual port is never
// confused with this suite's own server.
const PORT = 3417;
const BASE_URL = `http://127.0.0.1:${PORT}`;
// Second server for prelaunch.spec.ts: same build, PRELAUNCH_HOLD_ENABLED=true.
// Resend is pointed at a stand-in the spec itself listens on (port 3419), so the
// countdown email's real content is captured without sending anything.
const PRELAUNCH_PORT = 3418;
const PRELAUNCH_URL = `http://127.0.0.1:${PRELAUNCH_PORT}`;
// Third server for app-experience.spec.ts: same build, APP_EXPERIENCE_ENABLED=true.
// Kept separate so the flag never changes Home/Settings for the visual baselines.
const APP_EXPERIENCE_PORT = 3422;
const APP_EXPERIENCE_URL = `http://127.0.0.1:${APP_EXPERIENCE_PORT}`;
// Fourth server for phone-numbers.spec.ts: same build, number verification on.
// Pindo is pointed at a stand-in the spec listens on (port 3424): no SMS is sent.
const PHONE_PORT = 3423;
const PHONE_URL = `http://127.0.0.1:${PHONE_PORT}`;
// Another server for prelaunch-opening.spec.ts on the SAME database. The hold
// flag is on for both; the spec flips public.platform_launch_state (the
// console's launch switch) itself, and both servers read it uncached.
const OPEN_PORT = 3425;

export default defineConfig({
  testDir: "./e2e",
  // Every authenticated test shares the ONE seeded e2e user (test-users.ts)
  // and mutates its server-side ui_preferences row (nav order, balance/
  // privacy toggles, the relocation notice) - running those tests in
  // parallel workers races on that one row (a save from worker A can
  // clobber a concurrent read-modify-write from worker B). Forced fully
  // serial rather than per-file isolation (test.describe.serial), since
  // the race is cross-FILE (nav-reorder.spec.ts and privacy.spec.ts both
  // touch the same row), not just within one file. A distinct e2e user
  // per spec file would allow real parallelism again, but adds a real
  // signup per file for a suite this size that isn't worth it yet - see
  // e2e/README.md.
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "html",
  timeout: 30_000,

  expect: {
    // Visual-regression tolerance: a few pixels of anti-aliasing/font
    // hinting difference across machines is expected; a real layout
    // regression is not. See master prompt §20.5.
    toHaveScreenshot: { maxDiffPixelRatio: 0.02, stylePath: "./e2e/screenshot.css" },
  },

  use: {
    baseURL: BASE_URL,
    trace: "on-first-retry",
    video: "retain-on-failure",
    screenshot: "only-on-failure",
  },

  webServer: [{
    command: "npm run build && npm run start -- -p 3417",
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    // SCAN_TO_PAY_ENABLED is opt-in (off unless exactly "true", unlike the
    // other Pay flags) - pay-scan.spec.ts needs the server-side gate open
    // to render the "Scan to pay" launcher entry + its server actions.
    // BILLS_ENABLED / BILLS_EXTRACTION_ENABLED turn on the Bills &
    // Expenses surface and its Phase 2 worker for bills-intake.spec.ts /
    // bills-extraction.spec.ts. AI_PROVIDER=mock makes the extractor
    // return a deterministic invoice with no API key. REPORT_CRON_SECRET
    // lets the extraction spec drive the cron route directly. All inert
    // for every other spec (nothing else routes through those gates).
    env: {
      PORT: String(PORT),
      SCAN_TO_PAY_ENABLED: "true",
      // The mobile app's API (/api/mobile/*) is dark unless exactly "true";
      // mobile-api.spec.ts drives it with a bearer token, no cookie.
      MOBILE_API_ENABLED: "true",
      REFERRALS_ENABLED: "true",
      BILLS_ENABLED: "true",
      BILLS_EXTRACTION_ENABLED: "true",
      AI_PROVIDER: "mock",
      REPORT_CRON_SECRET: "e2e-bills-cron-secret",
      // Financial Statements: opens /reports/statements + its actions for
      // statements.spec.ts. Inert for every other spec.
      FINANCIAL_STATEMENTS_ENABLED: "true",
      // Insights Center (/insights, OneLedger 3.0): dark unless exactly
      // "true"; insights.spec.ts needs it. Adds no navigation entry, only a
      // link on /reports, so it is inert for every other spec.
      INSIGHTS_CENTER_ENABLED: "true",
      // People & merchants (/people, OneLedger 3.0): dark unless exactly "true";
      // people.spec.ts needs it. It adds one entry to the More menu, which no
      // other spec counts or snapshots.
      COUNTERPARTIES_ENABLED: "true",
      // Wallets (/wallets, balance labels + "I checked my balance") for
      // wallets.spec.ts. Also opens GET /api/mobile/accounts; adds no
      // navigation entry, only a link on /settings/accounts.
      BALANCE_PROVENANCE_ENABLED: "true",
      // Fee calculator (/pay/fees, GET /api/mobile/fees/estimate) for fees.spec.ts.
      // Adds only a link on the eKash network page.
      FEE_CALCULATOR_ENABLED: "true",
      // Payment splits (a payment sent as several transfers) for
      // pay-splits.spec.ts and the split routes in mobile-api.spec.ts. Opt-in
      // (off unless exactly "true"). Adds an eKash checkbox and a link to the
      // person / merchant payment form, nothing else.
      PAY_SPLITS_ENABLED: "true",
      // Integrations: the base area + Import Studio + Export Center for
      // integrations-nav.spec.ts / integrations-import.spec.ts. These
      // default on ("on unless exactly false"); set explicitly so the
      // suite is stable if that default ever changes. Sync / workbooks /
      // developer stay off (their own opt-in flags), so the connect
      // wizard's two-way option correctly reads "Not enabled".
      INTEGRATIONS_ENABLED: "true",
      INTEGRATIONS_IMPORT_STUDIO_ENABLED: "true",
      INTEGRATIONS_EXPORT_CENTER_ENABLED: "true",
    },
  }, {
    // Reuses the build the first server makes (Playwright starts them in order).
    command: `npm run start -- -p ${PRELAUNCH_PORT}`,
    url: PRELAUNCH_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      PORT: String(PRELAUNCH_PORT),
      PRELAUNCH_HOLD_ENABLED: "true",
      LAUNCH_STATE_CACHE_MS: "0",
      REPORT_CRON_SECRET: "e2e-opening-cron-secret",
      RESEND_API_KEY: "re_e2e_stand_in",
      RESEND_FROM_EMAIL: "e2e@oneledger.test",
      RESEND_BASE_URL: "http://127.0.0.1:3419",
    },
  }, {
    command: `npm run start -- -p ${OPEN_PORT}`,
    url: `http://127.0.0.1:${OPEN_PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      PORT: String(OPEN_PORT),
      PRELAUNCH_HOLD_ENABLED: "true",
      LAUNCH_STATE_CACHE_MS: "0",
      REPORT_CRON_SECRET: "e2e-opening-cron-secret",
      RESEND_API_KEY: "re_e2e_stand_in",
      RESEND_FROM_EMAIL: "e2e@oneledger.test",
      RESEND_BASE_URL: "http://127.0.0.1:3419",
    },
  }, {
    // Same build again for mfa-gate.spec.ts, which reads the recovery emails
    // from a stand-in it listens on (port 3421).
    command: "npm run start -- -p 3420",
    url: "http://127.0.0.1:3420",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      PORT: "3420",
      MOBILE_API_ENABLED: "true",
      REPORT_CRON_SECRET: "e2e-bills-cron-secret",
      RESEND_API_KEY: "re_e2e_stand_in",
      RESEND_FROM_EMAIL: "e2e@oneledger.test",
      RESEND_BASE_URL: "http://127.0.0.1:3421",
    },
  }, {
    command: `npm run start -- -p ${APP_EXPERIENCE_PORT}`,
    url: APP_EXPERIENCE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    // MOBILE_API_ENABLED: the phone app (guide clips) talks to this server too.
    env: { PORT: String(APP_EXPERIENCE_PORT), APP_EXPERIENCE_ENABLED: "true", MOBILE_API_ENABLED: "true" },
  },
  {
    command: `npm run start -- -p ${PHONE_PORT}`,
    url: PHONE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      PORT: String(PHONE_PORT),
      MOBILE_API_ENABLED: "true",
      PHONE_VERIFICATION_ENABLED: "true",
      UTILITY_FIXED_CODES_ENABLED: "true",
      PHONE_OTP_SECRET: "e2e-phone-otp-secret-not-for-live-use",
      PHONE_RATE_LIMIT_SECRET: "e2e-phone-rate-secret-not-for-live-use",
      PHONE_VERIFICATION_USER_ALLOWLIST: "*",
      PHONE_SMS_TRANSPORT: "stand-in",
      PINDO_SENDER_ID: "OneLedger",
      PINDO_COST_MINOR_SCALE: "1",
      PINDO_COST_CURRENCY: "RWF",
      PINDO_DLR_SECRET: "e2e-phone-delivery-secret-not-for-live-use",
      REPORT_CRON_SECRET: "e2e-phone-health-secret",
      PINDO_NONCHARGE_HTTP_STATUSES: "400",
      PINDO_API_TOKEN: "e2e-stand-in",
      PINDO_BASE_URL: "http://127.0.0.1:3424",
    },
  },
  // The phone app's web export, only when recording guide clips
  // (.github/workflows/record-guide-clips.yml sets GUIDE_PHONE_APP_DIR).
  ...(process.env.GUIDE_PHONE_APP_DIR
    ? [{
        command: `node scripts/guides/serve-static.mjs ${process.env.GUIDE_PHONE_APP_DIR} 3430`,
        url: "http://127.0.0.1:3430",
        reuseExistingServer: !process.env.CI,
        timeout: 60_000,
      }]
    : [])],

  projects: [
    {
      name: "setup",
      testMatch: /.*\.setup\.ts/,
    },

    // Runs with no auth dependency at all - the unauthenticated shell
    // (login/signup) never needs the local-Supabase test user, so this
    // project can run standalone even when nothing but a dev server is
    // available.
    // Pre-launch hold: its own server (hold on) and no auth dependency.
    {
      name: "prelaunch",
      testMatch: /prelaunch(-opening)?\.spec\.ts/,
      use: { ...devices["Desktop Chrome"], baseURL: PRELAUNCH_URL, viewport: { width: 1280, height: 900 } },
    },

    // App Experience (Classic / Express): its own server with the flag on,
    // signed in as the shared e2e user.
    {
      name: "app-experience",
      testMatch: /app-experience\.spec\.ts/,
      use: {
        ...devices["Desktop Chrome"],
        baseURL: APP_EXPERIENCE_URL,
        viewport: { width: 1280, height: 900 },
        storageState: AUTH_STORAGE_STATE_PATH,
      },
      dependencies: ["setup"],
    },

    // Guide clips (e2e/guides/*.capture.ts): records the short real-app
    // clips that in-app suggestions and how-to guides play. Never part of
    // the normal e2e run (the default testMatch skips *.capture.ts); only
    // .github/workflows/record-guide-clips.yml asks for this project. A
    // phone-sized screen at 2x so the clips stay sharp when scaled down.
    {
      name: "guide-clips",
      testMatch: /\.capture\.ts$/,
      use: {
        ...devices["Pixel 7"],
        baseURL: APP_EXPERIENCE_URL,
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 2,
        storageState: AUTH_STORAGE_STATE_PATH,
      },
      dependencies: ["setup"],
    },

    // Number verification: its own server with the flag on.
    {
      name: "phone-verification",
      testMatch: /phone-numbers\.spec\.ts/,
      use: {
        ...devices["Desktop Chrome"],
        baseURL: PHONE_URL,
        trace: "off", video: "off", screenshot: "off",
        viewport: { width: 1280, height: 900 },
        storageState: AUTH_STORAGE_STATE_PATH,
      },
      dependencies: ["setup"],
    },

    {
      name: "unauthenticated",
      testMatch: /(unauthenticated|brand-splash)\.spec\.ts/,
      use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 } },
    },

    // Chrome/Chromium desktop - the project's primary supported desktop
    // browser (master prompt §19). storageState here is what actually
    // carries the "setup" project's real login into every test in this
    // project - `dependencies` alone only guarantees run ORDER, it does
    // not apply the saved session on its own.
    {
      name: "chromium-desktop",
      testIgnore: /(unauthenticated|brand-splash|prelaunch(-opening)?|app-experience|phone-numbers)\.spec\.ts/,
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1280, height: 900 },
        storageState: AUTH_STORAGE_STATE_PATH,
        // Headless Chromium ships no real camera; pay-scan.spec.ts needs
        // getUserMedia to resolve so the scanner reaches its "camera on"
        // shell state. These flags feed a synthetic stream and auto-accept
        // the permission prompt. Inert for every other spec - nothing else
        // calls getUserMedia. (Headless Chromium also ships no
        // BarcodeDetector, so pay-scan.spec.ts asserts the shell only, not
        // a live decode - that stays manual device QA.)
        launchOptions: {
          args: [
            "--use-fake-device-for-media-stream",
            "--use-fake-ui-for-media-stream",
          ],
        },
      },
      dependencies: ["setup"],
    },

    // Cross-browser / cross-device projects run the FUNCTIONAL + a11y +
    // responsive-layout specs only. `visual.spec.ts` is deliberately
    // excluded here: pixel-level visual regression is a single-browser
    // (chromium-desktop) concern in this repo - its snapshots are only
    // captured for that project - and `brand-splash` / `unauthenticated`
    // have their own dedicated project. `pay-scan` needs Chromium's
    // fake-media flags WebKit ignores. So these three projects exist to
    // catch real WebKit/iPhone/Android behavior differences in the core
    // journeys (login, signup, onboarding, shell nav, connections,
    // pairing, amount fields, keyboard/zoom) - audit CI gap + master
    // prompt sections 10 and 60.
    {
      name: "chrome-android",
      testIgnore:
        /(unauthenticated|brand-splash|prelaunch(-opening)?|app-experience|phone-numbers|pay-scan|visual|integrations-import)\.spec\.ts/,
      use: { ...devices["Pixel 7"], storageState: AUTH_STORAGE_STATE_PATH },
      dependencies: ["setup"],
    },

    // Safari on macOS. Excludes pay-scan.spec.ts: WebKit ignores the
    // Chromium fake-media flags, so getUserMedia can't resolve headlessly.
    {
      name: "webkit-desktop",
      testIgnore:
        /(unauthenticated|brand-splash|prelaunch(-opening)?|app-experience|phone-numbers|pay-scan|visual|integrations-import)\.spec\.ts/,
      use: {
        ...devices["Desktop Safari"],
        viewport: { width: 1280, height: 900 },
        storageState: AUTH_STORAGE_STATE_PATH,
      },
      dependencies: ["setup"],
    },

    // Mobile Safari (iPhone) - safe-area insets, dynamic toolbar quirks,
    // and iOS Safari focus-zoom on sub-16px inputs (master prompt section
    // 10). Excludes pay-scan.spec.ts for the same reason as webkit-desktop.
    {
      name: "mobile-safari",
      testIgnore:
        /(unauthenticated|brand-splash|prelaunch(-opening)?|app-experience|phone-numbers|pay-scan|visual|integrations-import)\.spec\.ts/,
      use: { ...devices["iPhone 14"], storageState: AUTH_STORAGE_STATE_PATH },
      dependencies: ["setup"],
    },
  ],
});
