"use client";

import { AUTH_STAGE_ROUTES } from "../lib/auth-stage-routes";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { OneLedgerLogo } from "./brand/OneLedgerLogo";
import {
  EXPIRE_SIGNIN_GREETING,
  shouldDiscardGreeting,
} from "../lib/brand/signin-greeting";
import { HomeIcon, InboxIcon, ListIcon, MoreIcon, TargetIcon } from "./icons";
import { LiveDataSync } from "./LiveDataSync";
import { InsightGlimpse } from "./InsightGlimpse";
import { InboxButton } from "./InboxButton";
import { useSlidingHighlight } from "./motion/useSlidingHighlight";
import { MoreSheet } from "./MoreSheet";
import { ProfileMenu } from "./ProfileMenu";
import type { MyAvatar } from "../lib/profile/avatar-data";
import { PrivacyProvider } from "./PrivacyProvider";
import { PayProvider } from "./pay/PayProvider";
import { PayTrigger } from "./pay/PayTrigger";
import { ReportsButton } from "./ReportsButton";
import {
  type ExperienceMode,
  isSurfaceVisible,
} from "../lib/experience-mode";
import {
  MORE_MENU_PREFIXES,
  PHONE_BAR_KEYS,
  PRIMARY_NAV,
  type PrimaryNavKey,
} from "../lib/navigation";
import type { WorkspaceSummary } from "../lib/queries";
import { COMPANY_LINE } from "../shared/company";

const NAV_ICONS: Record<
  PrimaryNavKey,
  (props: { className?: string }) => React.JSX.Element
> = {
  home: HomeIcon,
  activity: ListIcon,
  inbox: InboxIcon,
  plan: TargetIcon,
};

function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

// First-run routes get their own focused frame (own layout, own back
// control) - the app header and bottom nav would only invite the user to
// wander off mid-setup. `/onboarding/*` carries its own OnboardingTopBar;
// `/get-started` is the legacy resume view kept on the same footing.
function isFirstRunRoute(pathname: string): boolean {
  return pathname === "/onboarding" ||
    pathname.startsWith("/onboarding/") ||
    pathname === "/get-started";
}

/** One icon+label item in the phone bottom bar. */
function BottomNavLink({
  href,
  label,
  Icon,
  pathname,
}: {
  href: string;
  label: string;
  Icon: (props: { className?: string }) => React.JSX.Element;
  pathname: string;
}) {
  const active = isActive(pathname, href);
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className="flex min-w-16 flex-1 flex-col items-center gap-0.5 px-2 py-2.5 text-[11px] font-medium"
    >
      <Icon className={`h-6 w-6 ${active ? "text-accent" : "text-text-muted"}`} />
      <span className={active ? "text-accent" : "text-text-muted"}>{label}</span>
    </Link>
  );
}

export function AppShell({
  children,
  userEmail,
  workspaces,
  activeWorkspaceId,
  hideBalance,
  privacyMode,
  payEnabled,
  assistedPayEnabled,
  paymentRequestsEnabled,
  counterpartiesEnabled,
  scanToPayEnabled,
  integrationsEnabled,
  profileAvatar = null,
  experienceMode,
  businessSurfacesEnabled,
  walletsEnabled,
  insightsEnabled,
  forecastEnabled,
  feeCalculatorEnabled,
  paySplitsEnabled = false,
  recurringEnabled = false,
  inboxBadgeCount,
  insightGlimpse,
}: {
  children: React.ReactNode;
  userEmail: string | null;
  workspaces: WorkspaceSummary[];
  activeWorkspaceId: string | null;
  hideBalance: boolean;
  privacyMode: boolean;
  payEnabled: boolean;
  assistedPayEnabled: boolean;
  /** PAYMENT_REQUESTS_ENABLED (+ allowlist) for the active workspace. */
  paymentRequestsEnabled: boolean;
  /** COUNTERPARTIES_ENABLED (+ allowlist) for the active workspace. */
  counterpartiesEnabled: boolean;
  scanToPayEnabled: boolean;
  integrationsEnabled: boolean;
  profileAvatar?: Pick<MyAvatar, "name" | "avatar" | "photoUrl"> | null;
  /** The active Space's experience mode - decides surface visibility only. */
  experienceMode: ExperienceMode;
  /** Whether the dark-by-default Business-only surfaces are switched on. */
  businessSurfacesEnabled: boolean;
  /** BALANCE_PROVENANCE for the active Space: shows Wallets in More. */
  walletsEnabled: boolean;
  /** INSIGHTS_CENTER for the active Space: shows Insights in More. */
  insightsEnabled: boolean;
  /** INTELLIGENCE for the active Space: shows the cash-flow forecast in More. */
  forecastEnabled: boolean;
  feeCalculatorEnabled: boolean;
  paySplitsEnabled?: boolean;
  /** RECURRING_PAYMENTS for the active Space: shows Recurring payments in More. */
  recurringEnabled?: boolean;
  /** Count on the header inbox icon (unread notifications + open attention
   *  rows). Already 0 when the caller has the badge preference off. */
  inboxBadgeCount: number;
  /** One-line insight summary to flash at the top of any page for ~30s,
   *  or null. Resolved server-side (already de-duped / rate-limited). */
  insightGlimpse: string | null;
}) {
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);
  const moreActive = MORE_MENU_PREFIXES.some((p) => isActive(pathname, p));

  // A "welcome back" belongs to the first signed-in screen only. If that is
  // not Home, drop the marker so it cannot surface later.
  useEffect(() => {
    if (userEmail && shouldDiscardGreeting(pathname)) {
      document.cookie = EXPIRE_SIGNIN_GREETING;
    }
  }, [userEmail, pathname]);

  // Show the app chrome only for a signed-in user who is NOT in first-run
  // setup. Unauthenticated pages (login/signup/verify) never had it; the
  // onboarding subtree opts out too so setup stays a single focused task.
  // The signed-out "split stage" screens fill the window; the two-step screen
  // is signed in but is part of signing in, so it has no navigation either.
  const stage = AUTH_STAGE_ROUTES.has(pathname);
  const showChrome = Boolean(userEmail) && !isFirstRunRoute(pathname) && !stage;

  // The fixed financial-journey nav, filtered by the active experience
  // mode (personal/household/business all keep the four core destinations;
  // the filter is future-proofing + keeps navigation.ts the one source of
  // truth). Home/Transactions/Inbox/Plan; Reports/Categories/Settings live
  // in the grouped More sheet.
  const primaryNav = PRIMARY_NAV.filter((item) =>
    item.surface === null ||
    isSurfaceVisible(experienceMode, item.surface, {
      businessEnabled: businessSurfacesEnabled,
    })
  ).map((item) => ({
    href: item.href,
    label: item.label,
    Icon: NAV_ICONS[item.key],
  }));
  const { navRef, pillRef } = useSlidingHighlight(
    primaryNav.find((item) => isActive(pathname, item.href))?.href ??
      (moreActive ? "more" : null),
  );
  const phoneBar = PHONE_BAR_KEYS.map((key) => {
    const item = PRIMARY_NAV.find((i) => i.key === key)!;
    return { href: item.href, label: item.label, Icon: NAV_ICONS[key] };
  });

  const shell = (
    <div className="flex min-h-full flex-col">
      {showChrome && <LiveDataSync workspaceId={activeWorkspaceId} />}
      {showChrome && <InsightGlimpse headline={insightGlimpse} />}

      {/* Unified authenticated header - one definition for every device
          size, so mobile and desktop can never drift into two competing
          navigation/account implementations. Brand left; Reports icon
          and the profile menu (email, workspace switcher, settings
          shortcuts, sign-out) on the right. Absent on unauthenticated
          pages (no user yet) and during first-run setup. */}
      {showChrome && userEmail && (
        <header className="sticky top-0 z-10 border-b border-border-subtle bg-surface/95 backdrop-blur">
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6 lg:max-w-5xl lg:px-8">
            <Link href="/" aria-label="OneLedger home" className="shrink-0">
              <OneLedgerLogo variant="mark" height={28} decorative className="lg:hidden" />
              <OneLedgerLogo height={28} decorative className="hidden lg:block" />
            </Link>

            {/* Desktop/tablet primary nav lives inline in the header, to
                the left of the account controls, rather than as a second
                stacked bar - compact icon+label pills, ordered per the
                caller's saved preference. Kicks in at lg: (1024px), not
                sm: (640px) - 5 full-text-label pills plus the logo and
                header icons don't fit in the 640-1023px range (a real
                overflow bug caught by e2e/responsive-matrix.spec.ts's
                tablet-portrait/768px case), and lg: is already where the
                dashboard's own two-column grid switches, so the two
                breakpoints stay in sync. */}
            <nav
              ref={navRef}
              aria-label="Primary"
              className="relative isolate hidden flex-1 items-center justify-center gap-1 lg:flex"
            >
              {/* Seen only while it slides; the tabs own their resting look. */}
              <span
                ref={pillRef}
                aria-hidden="true"
                className="pointer-events-none absolute -z-10 rounded-full bg-[var(--primary-action)] opacity-0"
              />
              {primaryNav.map(({ href, label }) => {
                const active = isActive(pathname, href);
                return (
                  <Link
                    key={href}
                    href={href}
                    data-tab={href}
                    aria-current={active ? "page" : undefined}
                    className={`rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
                      active
                        ? "bg-accent text-accent-foreground"
                        : "text-text-secondary hover:bg-background hover:text-text-primary"
                    }`}
                  >
                    {label}
                  </Link>
                );
              })}
              <button
                type="button"
                onClick={() => setMoreOpen(true)}
                aria-haspopup="dialog"
                aria-expanded={moreOpen}
                data-tab="more"
                aria-current={moreActive ? "page" : undefined}
                className={`rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
                  moreActive
                    ? "bg-accent text-accent-foreground"
                    : "text-text-secondary hover:bg-background hover:text-text-primary"
                }`}
              >
                More
              </button>
            </nav>

            <div className="flex shrink-0 items-center gap-1.5">
              {payEnabled && <PayTrigger variant="desktop" />}
              <InboxButton count={inboxBadgeCount} />
              <ReportsButton />
              <ProfileMenu
                userEmail={userEmail}
                workspaces={workspaces}
                activeWorkspaceId={activeWorkspaceId}
                integrationsEnabled={integrationsEnabled}
                profileAvatar={profileAvatar}
              />
            </div>
          </div>
        </header>
      )}

      {/* Wider (not full-bleed) on large screens - see master prompt §10:
          "constrained but appropriately wider content container" -
          giving Home's desktop two-column grid (app/page.tsx) room to
          breathe without stretching every other page's simple stacked
          lists to an uncomfortable width. */}
      <main
        className={stage
          ? "w-full flex-1"
          : "mx-auto w-full max-w-3xl flex-1 px-4 pb-24 pt-5 sm:px-6 sm:pb-10 sm:pt-6 lg:max-w-5xl lg:px-8"}
      >
        {children}
      </main>

      {/* Signed-out and first-run pages. Signed-in users find this in Settings,
          and the full-window sign-in screens carry it inside AuthStage. */}
      {!showChrome && !stage && (
        <footer className="px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] text-center text-xs text-text-muted">
          {COMPANY_LINE}
        </footer>
      )}

      {/* Phone/tablet: a FIXED five-slot bottom bar - Home, Transactions, the
          elevated Pay action dead-centre, Plan, and More (master prompt
          section 19). Deliberately NOT the same list as the desktop header
          nav: the phone bar's slots have fixed roles, Inbox is reached
          from the header icon at this width, and Categories / Reports /
          Settings live in the More sheet. Visible below lg: (1024px).
          Absent on auth pages and during first-run setup. */}
      {showChrome && (
        <>
          <nav
            aria-label="Primary"
            className="fixed inset-x-0 bottom-0 z-10 border-t border-border-subtle bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
          >
            <div className="mx-auto flex max-w-3xl items-stretch justify-around">
              <BottomNavLink href="/" label="Home" Icon={HomeIcon} pathname={pathname} />
              <BottomNavLink
                href={phoneBar[0].href}
                label={phoneBar[0].label}
                Icon={phoneBar[0].Icon}
                pathname={pathname}
              />
              {payEnabled && <PayTrigger variant="mobile" />}
              <BottomNavLink
                href={phoneBar[1].href}
                label={phoneBar[1].label}
                Icon={phoneBar[1].Icon}
                pathname={pathname}
              />
              <button
                type="button"
                onClick={() => setMoreOpen(true)}
                aria-haspopup="dialog"
                aria-expanded={moreOpen}
                aria-current={moreActive ? "page" : undefined}
                className="flex min-w-16 flex-1 flex-col items-center gap-0.5 px-2 py-2.5 text-[11px] font-medium"
              >
                <MoreIcon
                  className={`h-6 w-6 ${moreActive ? "text-accent" : "text-text-muted"}`}
                />
                <span className={moreActive ? "text-accent" : "text-text-muted"}>More</span>
              </button>
            </div>
          </nav>
          <MoreSheet
            open={moreOpen}
            onClose={() => setMoreOpen(false)}
            payEnabled={payEnabled}
            assistedPayEnabled={assistedPayEnabled}
            paymentRequestsEnabled={paymentRequestsEnabled}
            counterpartiesEnabled={counterpartiesEnabled}
            integrationsEnabled={integrationsEnabled}
            experienceMode={experienceMode}
            businessSurfacesEnabled={businessSurfacesEnabled}
            walletsEnabled={walletsEnabled}
            insightsEnabled={insightsEnabled}
            forecastEnabled={forecastEnabled}
            feeCalculatorEnabled={feeCalculatorEnabled}
            paySplitsEnabled={paySplitsEnabled}
            recurringEnabled={recurringEnabled}
          />
        </>
      )}
    </div>
  );

  return (
    <PrivacyProvider initialHideBalance={hideBalance} privacyMode={privacyMode}>
      <PayProvider
        enabled={Boolean(userEmail) && payEnabled}
        assistedEnabled={Boolean(userEmail) && assistedPayEnabled}
        scanEnabled={Boolean(userEmail) && scanToPayEnabled}
      >
        {shell}
      </PayProvider>
    </PrivacyProvider>
  );
}
