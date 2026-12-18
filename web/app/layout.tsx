import { owesReenrollment, owesSecondFactor } from "../lib/auth/step-up";
import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
// `geist/font/sans` is `next/font/local` over the woff2 files bundled in
// the `geist` npm package - no Google Fonts fetch, so `next build` works
// fully offline (audit F13). Same typeface + same `--font-geist-sans`
// variable as the old `next/font/google` import, so nothing visual moves.
import { isOneLedger3FlagEnabled } from "../lib/oneledger3-flags";
import { GeistSans } from "geist/font/sans";
import { AppShell } from "../components/AppShell";
import { isDefaultAvatar } from "../lib/profile/avatar";
import { getMyAvatar } from "../lib/profile/avatar-data";
import { BrandSplashScreen, SPLASH_CRITICAL_CSS } from "../components/brand/BrandSplashScreen";
import { supabaseSession } from "../lib/supabase-session-server";
import {
  getActiveWorkspaceId,
  getInboxBadgeCount,
  getUiPreferences,
  getUserWorkspaces,
} from "../lib/queries";
import { isPaymentRequestsEnabledForWorkspace } from "../lib/payment-requests/owner";
import { isCounterpartiesEnabledFor } from "../lib/counterparties/directory";
import {
  isAssistedPayEnabled,
  isPayServicesEnabled,
  isPaySplitsEnabled,
  isScanToPayEnabled,
} from "../lib/pay/gate";
import { isIntegrationsEnabled } from "../lib/integrations/gate";
import {
  isBusinessSurfacesEnabled,
  resolveExperienceMode,
} from "../lib/experience-mode/gate";
import {
  getIntelligenceInsights,
  isIntelligenceEnabled,
} from "../lib/intelligence/insights";
import { summariseInsights } from "../lib/intelligence/summary";
import { noteInsightChange } from "./actions/insight-glimpse";
import "./globals.css";
import { isRecurringPaymentsEnabled } from "../lib/recurring/gate";

// One <link rel="apple-touch-startup-image"> per iPhone family. Without
// these, an installed iOS PWA shows a solid BLACK screen for the whole
// cold-start / network wait before the web content paints; with them it
// shows the same white field + centred mark as the in-app splash, so the
// opening experience is branded end to end. Regenerate with
// scripts/generate-brand-assets.mjs (keep its DEVICES list in step) whenever
// the logo changes or a new device resolution ships.
const IOS_STARTUP_IMAGES = [
  { device: [320, 568, 2] },
  { device: [375, 667, 2] },
  { device: [414, 736, 3] },
  { device: [375, 812, 3] },
  { device: [414, 896, 2] },
  { device: [414, 896, 3] },
  { device: [390, 844, 3] },
  { device: [428, 926, 3] },
  { device: [393, 852, 3] },
  { device: [430, 932, 3] },
  { device: [402, 874, 3] },
  { device: [440, 956, 3] },
].map(({ device: [w, h, r] }) => ({
  url: `/brand/oneledger/startup/apple-splash-${w * r}-${h * r}.png`,
  media: `(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${r}) and (orientation: portrait)`,
}));

export const metadata: Metadata = {
  title: "OneLedger",
  description: "MoMo balance, transactions, and categories.",
  applicationName: "OneLedger",
  appleWebApp: {
    capable: true,
    title: "OneLedger",
    statusBarStyle: "default",
    startupImage: IOS_STARTUP_IMAGES,
  },
  other: {
    // Next 16 only emits the modern `mobile-web-app-capable`. iOS Safari
    // still gates `apple-touch-startup-image` (the branded PWA launch
    // screen, below) on the legacy Apple-prefixed tag, so without this
    // an installed PWA ignores all of IOS_STARTUP_IMAGES and shows solid
    // black for the whole cold start. Emit it explicitly.
    "apple-mobile-web-app-capable": "yes",
  },
  openGraph: {
    title: "OneLedger",
    siteName: "OneLedger",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#faf7ef",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const supabase = await supabaseSession();
  const {
    data: { user: authUser },
  } = await supabase.auth.getUser();
  // Until the two-step code is entered the shell behaves as signed out, so
  // the code page itself loads and shows none of the account's data.
  const accessToken = authUser?.factors?.length || authUser?.app_metadata?.mfa_reenroll
    ? (await supabase.auth.getSession()).data.session?.access_token
    : null;
  const owesCode = authUser
    ? owesReenrollment(accessToken, authUser.app_metadata) ||
      (!!authUser.factors?.length && owesSecondFactor(accessToken, authUser.factors))
    : false;
  const user = owesCode ? null : authUser;

  // Documented kill switch for the branded opening screen. Also how the
  // e2e suite opts out globally so the splash never interferes with the
  // hundreds of existing navigation / visual specs (see e2e/fixtures.ts);
  // e2e/brand-splash.spec.ts clears the cookie to test the real feature.
  const splashDisabled =
    (await cookies()).get("oneledger_splash_off")?.value === "1";

  // Fetched once here, in the root layout, and threaded down as props -
  // never re-fetched separately by the header, mobile nav, desktop nav,
  // or dashboard components (master prompt §18's "single source of
  // truth" requirement). This also gives the shell its nav order and
  // privacy preference on the very first server-rendered paint, so there
  // is no client-side fetch and no flash of an unmasked balance or a
  // default nav order before the real one loads (§6.4/§11.1).
  const [workspaces, activeWorkspaceId, uiPreferences, inboxBadgeCount] =
    user
      ? await Promise.all([
        getUserWorkspaces(),
        getActiveWorkspaceId(),
        getUiPreferences(),
        getInboxBadgeCount(),
      ])
      : [
        [],
        null,
        {
          hideBalance: false,
          privacyMode: false,
          showInboxBadge: true,
        },
        0,
      ];

  // Server-authoritative: the global Pay action only renders where the
  // feature is on for this user's workspace (env flag + optional
  // allowlist, see lib/pay/gate.ts). Every Pay/USSD action re-checks
  // this independently - the flag is not merely a hidden button.
  const payEnabled = Boolean(user) && isPayServicesEnabled(activeWorkspaceId);
  const assistedPayEnabled = payEnabled && isAssistedPayEnabled(activeWorkspaceId);
  const scanToPayEnabled = payEnabled && isScanToPayEnabled(activeWorkspaceId);
  // Non-custodial payment requests (OneLedger 3.0): opt-in flag + optional
  // allowlist, independent of the outbound Pay & Services flags. The page and
  // its actions re-check this on the server.
  const paymentRequestsEnabled = Boolean(user) &&
    isPaymentRequestsEnabledForWorkspace(
      {
        PAYMENT_REQUESTS_ENABLED: process.env.PAYMENT_REQUESTS_ENABLED,
        PAYMENT_REQUESTS_WORKSPACE_ALLOWLIST:
          process.env.PAYMENT_REQUESTS_WORKSPACE_ALLOWLIST,
      },
      activeWorkspaceId,
    );
  // People & merchants (OneLedger 3.0): same opt-in flag + allowlist as the
  // mobile API; the pages and actions re-check it on the server.
  const counterpartiesEnabled = Boolean(user) &&
    isCounterpartiesEnabledFor(process.env, activeWorkspaceId);
  // The person's own avatar for the account button; null for the default one,
  // so a plain account renders exactly as before.
  const me = user ? await getMyAvatar() : null;
  const profileAvatar = me && !isDefaultAvatar(me.avatar)
    ? { name: me.name, avatar: me.avatar, photoUrl: me.photoUrl }
    : null;
  const integrationsEnabled =
    Boolean(user) && isIntegrationsEnabled(activeWorkspaceId);

  // Experience mode (assessment section 6.2): derived from the active
  // Space's kind, decides which surfaces are visible - never an
  // authorization check. Business-only surfaces stay dark until their
  // rollout flag is on.
  const experienceMode = resolveExperienceMode(activeWorkspaceId, workspaces);
  // More-menu entries for pages that are dark unless their flag covers this
  // Space (the pages re-check on the server; this only decides what is listed).
  const walletsEnabled = Boolean(user) &&
    isOneLedger3FlagEnabled(process.env, "BALANCE_PROVENANCE", activeWorkspaceId);
  const insightsEnabled = Boolean(user) &&
    isOneLedger3FlagEnabled(process.env, "INSIGHTS_CENTER", activeWorkspaceId);
  const forecastEnabled = Boolean(user) && isIntelligenceEnabled(activeWorkspaceId);
  // Fee calculator (OneLedger 3.0): its own opt-in flag + allowlist, and it lives
  // under Pay & Services, so that gate must cover the workspace too. The page and
  // the mobile endpoint re-check both on the server.
  const feeCalculatorEnabled = payEnabled &&
    isOneLedger3FlagEnabled(process.env, "FEE_CALCULATOR", activeWorkspaceId);
  // Save On (a payment in parts): opt-in PAY_SPLITS_ENABLED; the page re-checks it.
  const paySplitsEnabled = Boolean(user) && isPaySplitsEnabled(activeWorkspaceId);
  // Recurring payments: opt-in RECURRING_PAYMENTS_ENABLED; the page re-checks it.
  const recurringEnabled = Boolean(user) && isRecurringPaymentsEnabled(activeWorkspaceId);
  const businessSurfacesEnabled = Boolean(user) &&
    isBusinessSurfacesEnabled(activeWorkspaceId);

  // Insight glimpse (ADR 0014): when the forecast picture moved, show a
  // one-line banner on any page for ~30s and log it to Notifications.
  // note_insight_change() de-dupes + rate-limits; it returns true only on
  // the render that actually enqueued a notification. getIntelligenceInsights
  // is React-cache()'d, so Home does not recompute it.
  let insightGlimpse: string | null = null;
  if (user && activeWorkspaceId && isIntelligenceEnabled(activeWorkspaceId)) {
    const g = summariseInsights(await getIntelligenceInsights());
    if (g && await noteInsightChange(activeWorkspaceId, g)) {
      insightGlimpse = g.headline;
    }
  }

  return (
    <html lang="en" className={`${GeistSans.variable} h-full antialiased`}>
      <body className="min-h-full bg-background font-sans text-text-primary">
        {/* Critical opening-screen CSS, hoisted into <head> by React so it
            applies on the first frame - it must not wait for the app's
            main (render-blocking) stylesheet, which on a slow connection
            arrives after the splash markup has already been parsed. */}
        <style
          href="oneledger-splash-critical"
          precedence="high"
          dangerouslySetInnerHTML={{ __html: SPLASH_CRITICAL_CSS }}
        />
        {/* First child of <body>: in the initial SSR HTML so a white field
            + centred logo paint before hydration, with the app mounting
            behind it. Removes itself from the DOM once it finishes.  */}
        <BrandSplashScreen disabled={splashDisabled} />
        <AppShell
          userEmail={user?.email ?? null}
          workspaces={workspaces}
          activeWorkspaceId={activeWorkspaceId}
          hideBalance={uiPreferences.hideBalance}
          privacyMode={uiPreferences.privacyMode}
          payEnabled={payEnabled}
          assistedPayEnabled={assistedPayEnabled}
          paymentRequestsEnabled={paymentRequestsEnabled}
          counterpartiesEnabled={counterpartiesEnabled}
          scanToPayEnabled={scanToPayEnabled}
          integrationsEnabled={integrationsEnabled}
          profileAvatar={profileAvatar}
          experienceMode={experienceMode}
          businessSurfacesEnabled={businessSurfacesEnabled}
          walletsEnabled={walletsEnabled}
          insightsEnabled={insightsEnabled}
          forecastEnabled={forecastEnabled}
          feeCalculatorEnabled={feeCalculatorEnabled}
          paySplitsEnabled={paySplitsEnabled}
          recurringEnabled={recurringEnabled}
          inboxBadgeCount={uiPreferences.showInboxBadge ? inboxBadgeCount : 0}
          insightGlimpse={insightGlimpse}
        >
          {children}
        </AppShell>
      </body>
    </html>
  );
}
