import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";
import { accountBlocked, openBeforeSecondFactor, owesReenrollment, owesSecondFactor } from "./lib/auth/step-up";
import { mustStayOnLaunchingSoon } from "./lib/launch-state";
import { PRELAUNCH_PATH } from "./lib/prelaunch";
import { parseAppExperience } from "./shared/app-experience";

// The domain-wide HTTP Basic Auth gate that used to sit here (Layer 1)
// is retired as of the auth-hardening work in commits 9acd6fd, 0286505,
// 084c937, 3eb31b7: per-account login lockout, /settings/security,
// organization workspaces/invites, and Resend-backed transactional
// email are all live and were walked through end-to-end on the real
// oneledger.me domain first. Real Supabase Auth session handling (below)
// plus the RLS policies in 20260821000000_phase_b_identity_and_tenancy.sql
// are now the sole boundary, as originally designed.

// Real Supabase Auth session. Public (no session required)
// routes are exactly the auth flow's own pages - everything else is a
// protected application route. This is server-side route protection
// (the actual boundary), never relied on as the only one - every
// workspace-scoped table also carries the RLS policies from
// 20260821000000_phase_b_identity_and_tenancy.sql as the real
// authorization backstop, so a route-protection bug here can misdirect a
// page but can never expose another workspace's data.
// Reachable without a session at all.
const PUBLIC_PATHS = [
  "/login",
  "/signup",
  // "Launching soon" page shown to newly created accounts (lib/prelaunch.ts).
  "/prelaunch",
  "/verify-email",
  "/auth/callback",
  // Where a signup-confirmation email link actually lands (see
  // app/auth/confirm/actions.ts) - a not-yet-authenticated visitor must be
  // able to reach it to click "Confirm my email".
  "/auth/confirm",
  "/auth/reset-password",
  // Must be reachable pre-auth: an invite recipient may not have an
  // account yet. The page itself bounces an unauthenticated visitor to
  // /login or /signup with ?next= pointing back here.
  "/invite",
  // Cross-device pairing handoff (device pairing v2). A phone scans a QR
  // from another device's wizard and lands here with a one-time code; it
  // needs no OneLedger session — the OneLedger Capture Shortcut redeems
  // the code. Renders 404 when DEVICE_PAIRING_V2 is unset.
  "/pair",
  // Public legal pages (e.g. /legal/android-privacy — the "Privacy policy"
  // URL in the OL Shortcuts Play Console listing). Must resolve for a
  // logged-out visitor and for Google's review crawler.
  "/legal",
  // Public statement-verification page (/verify/<token>) and its JSON API
  // (/api/verify/<token>). An accountant or lender who received a statement
  // PDF scans its QR and confirms the document's identity + integrity
  // without a OneLedger account. Shows no transaction data. Both 404 when
  // FINANCIAL_STATEMENTS_ENABLED is unset and are per-IP rate-limited.
  "/verify",
  "/api/verify",
  // Public payment-request page (/r/<token>) - a payer opening a shared
  // "please pay me" link has no OneLedger account. Shows only the minimum
  // needed to pay; 404 when PAYMENT_REQUESTS_ENABLED is unset; per-IP
  // rate-limited. Non-custodial: it never takes or verifies a payment.
  "/r",
  // Public invitation landing; never reveals a referrer identity or writes attribution.
  "/join",
  // An advertiser's private submission page (/advertiser/<token>). Partners have
  // no OneLedger account: the expiring token staff issue is the access control.
  "/advertiser",
];

// Of those, only these should redirect an already-signed-in user away -
// /auth/reset-password/confirm and /auth/callback must stay reachable
// even while signed in, since a password-reset flow *requires* the
// short-lived recovery session Supabase issues after the email link is
// clicked in order to actually set the new password.
const REDIRECT_IF_SIGNED_IN_PATHS = ["/login", "/signup"];

function matchesAny(pathname: string, paths: string[]): boolean {
  return paths.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          for (const { name, value } of cookiesToSet) {
            request.cookies.set(name, value);
          }
          response = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
        },
      },
    },
  );

  // Always call getUser() (not getSession()) - it validates the token
  // against Supabase Auth rather than trusting whatever is in the cookie,
  // and this call is also what refreshes an expiring session.
  const { data } = await supabase.auth.getUser();
  // A paused or suspended account is treated as signed out.
  const user = accountBlocked(data.user) ? null : data.user;

  const pathname = request.nextUrl.pathname;
  // Validate before rendering/streaming, so malformed invitation URLs get a
  // real 404 rather than a streamed notFound() response with HTTP 200.
  if (pathname.startsWith("/join/") && (process.env.REFERRALS_ENABLED !== "true" || !/^\/join\/([0-9a-f]{32}|[2-9a-hj-np-zA-HJ-NP-Z]{8})$/.test(pathname))) {
    return new NextResponse("Invitation unavailable", { status: 404, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer" } });
  }

  // Pre-launch hold backstop: a signed-in held account only ever sees the
  // "Launching soon" page (and its sign-out). API routes get a 403, not a
  // redirect. Checked last so the launch switch is read only for held accounts.
  if (
    user && !matchesAny(pathname, [PRELAUNCH_PATH, "/legal", "/advertiser"]) &&
    await mustStayOnLaunchingSoon(user.app_metadata)
  ) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "prelaunch_hold" }, { status: 403 });
    }
    return NextResponse.redirect(new URL(PRELAUNCH_PATH, request.url));
  }

  // With two-step verification on, a password alone reaches nothing but the
  // code prompt. The access token was just checked by getUser() above.
  // After a recovery, the same applies until two-step set-up is done again.
  if (
    user && (user.factors?.length || user.app_metadata?.mfa_reenroll === true) &&
    !openBeforeSecondFactor(pathname)
  ) {
    const { data: { session } } = await supabase.auth.getSession();
    const reenroll = owesReenrollment(session?.access_token, user.app_metadata) &&
      !user.factors?.some((f) => f.status === "verified");
    if (
      reenroll || owesSecondFactor(session?.access_token, user.factors) ||
      owesReenrollment(session?.access_token, user.app_metadata)
    ) {
      let refusal: NextResponse;
      if (pathname.startsWith("/api/")) {
        refusal = NextResponse.json({ error: "mfa_required" }, { status: 403 });
      } else {
        const mfaUrl = new URL(reenroll ? "/auth/mfa/setup" : "/auth/mfa", request.url);
        mfaUrl.searchParams.set("next", pathname + request.nextUrl.search);
        refusal = NextResponse.redirect(mfaUrl);
      }
      // Keep any session cookies getUser() refreshed.
      for (const cookie of response.cookies.getAll()) refusal.cookies.set(cookie);
      return refusal;
    }
  }

  // Approved question ordering is a public, read-only pre-account snapshot.
  // Match only this GET endpoint; keep adjacent paths and other methods protected.
  const publicGrowthConfiguration = request.method === "GET" && pathname === "/api/growth/configuration";
  if (!user && !publicGrowthConfiguration && !matchesAny(pathname, PUBLIC_PATHS)) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (user && matchesAny(pathname, REDIRECT_IF_SIGNED_IN_PATHS)) {
    return NextResponse.redirect(new URL("/", request.url));
  }

  // Signed out on the sign-in page: the next sign-in is a fresh launch again.
  if (!user && pathname === "/login" && request.cookies.has(LAUNCH_COOKIE)) {
    response.cookies.delete(LAUNCH_COOKIE);
  }

  // App Experience launch (docs/app-experiences/03_TECHNICAL_ARCHITECTURE.md).
  // Only the first full page load of "/" in a browser session counts as a
  // launch; every other route, a bookmark, a link with parameters, in-app
  // navigation (RSC requests), prefetches and later visits to Home are left
  // alone. Security, MFA and pre-launch checks above always run first.
  if (user && isLaunchRequest(request)) {
    response.cookies.set(LAUNCH_COOKIE, "1", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
    });
    if (await opensOnPay(request, supabase, user.id)) {
      const redirect = NextResponse.redirect(new URL("/pay", request.url));
      for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
      return redirect;
    }
  }

  return response;
}

const LAUNCH_COOKIE = "ol_launched";
const DEVICE_COOKIE = "ol_app_exp_device";

function isLaunchRequest(request: NextRequest): boolean {
  return (
    request.method === "GET" &&
    request.nextUrl.pathname === "/" &&
    request.nextUrl.search === "" &&
    !request.cookies.has(LAUNCH_COOKIE) &&
    request.headers.get("sec-fetch-dest") === "document" &&
    !request.headers.has("rsc") &&
    !request.headers.has("next-router-prefetch")
  );
}

// Cheap environment checks only; /pay itself applies the full Pay gate (and
// sends anyone without Pay back to Home - it cannot loop, the launch cookie
// is already set). Any doubt or error means Classic.
async function opensOnPay(
  request: NextRequest,
  supabase: ReturnType<typeof createServerClient>,
  userId: string,
): Promise<boolean> {
  if (process.env.APP_EXPERIENCE_ENABLED !== "true") return false;
  if (process.env.PAY_SERVICES_ENABLED === "false") return false;
  // A per-Space rollout is resolved where the Space is known (Settings, /pay); the launch stays Classic.
  if (process.env.APP_EXPERIENCE_WORKSPACE_ALLOWLIST?.trim()) return false;
  const device = parseAppExperience(request.cookies.get(DEVICE_COOKIE)?.value);
  if (device) return device === "express";
  try {
    const { data } = await supabase.from("profiles").select("app_experience").eq("id", userId).maybeSingle();
    return parseAppExperience((data as { app_experience?: unknown } | null)?.app_experience) === "express";
  } catch {
    return false;
  }
}

export const config = {
  // /api/cron/* is excluded: those routes authenticate via their own
  // shared-secret header (isAuthorizedCronRequest, cron-auth.ts), never
  // via a browser session - pg_cron/curl never carry a Supabase session
  // cookie, so leaving them subject to this session gate meant every
  // cron call was redirected to /login before the route handler's own
  // secret check ever ran (discovered via a manual curl smoke test
  // returning a 307 to /login instead of reaching the route).
  // /api/health/email and /api/admin/operational-health follow the same
  // operator-secret model. Keeping either behind the browser-session gate
  // makes the documented production checks return a login redirect before
  // their own authorization can run.
  //
  // /brand/* is excluded: it is nothing but static public brand artwork
  // (logo, mark, favicons, and the iOS PWA launch images). Gating it did
  // no security work - the files are world-readable in public/ - but it
  // did 307 every one of those images to /login for a logged-out
  // visitor, so an installed iOS PWA never got its apple-touch-startup-
  // image and fell back to a black launch screen.
  //
  // /v1/* is excluded: on api.oneledger.me these paths are rewritten
  // (next.config.ts, host-scoped) straight to the Supabase Edge Functions
  // gateway, which does its own x-device-key / x-processor-secret auth and
  // runs verify_jwt=false. This proxy runs before next.config rewrites, so
  // without the exclusion every device POST to https://api.oneledger.me/v1/*
  // was 307'd to /login before the rewrite could fire. The main domains
  // serve no /v1/* route, so excluding it there is a harmless 404.
  //
  // /api/v1/* is excluded: the developer REST API (Integrations Phase 4)
  // authenticates with an `Authorization: Bearer olk_...` key, never a
  // Supabase session cookie - web/lib/api/authenticate.ts. Leaving it
  // behind this session gate 307'd every key-authed request to /login
  // before the route's own bearer check could run. Each /api/v1 handler is
  // dark unless INTEGRATIONS_DEVELOPER_API_ENABLED === "true" and does its
  // own auth + scope + rate-limit checks.
  //
  // /api/mobile/* is excluded: the mobile app (ADR 0019) has no session
  // cookie. Each handler is dark unless MOBILE_API_ENABLED === "true" and
  // does its own auth (credentials for sign-in, a Supabase bearer JWT
  // elsewhere).
  // /api/billing/apple/* is excluded: App Store Server Notifications are posted
  // by Apple, never a browser. Behind this gate every one was 307'd to /login.
  // The route is dark until configured and verifies Apple's signature itself.
  // /api/waitlist is excluded: the public pre-launch sign-up posted by the
  // marketing site. It never has a session; the route does its own origin,
  // shape and rate checks.
  // Credential-free, Apple-signed installation files must be downloadable by
  // Shortcuts without a browser login. No account data lives under this prefix.
  matcher:
    "/((?!_next/static|_next/image|favicon.ico|icon.png|apple-icon.png|api/cron|api/v1/|api/mobile/|api/health/email|api/health/live|api/admin/operational-health|api/admin/phone-sms-health$|api/waitlist|api/partner-enquiries$|api/partner-links/email$|api/launch-status$|api/console/launch-opening$|api/billing/apple/|api/phone-sms/delivery$|brand/|guides/|shortcuts/v2/|v1/).*)",
};
