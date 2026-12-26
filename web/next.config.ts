import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";
import path from "node:path";

// `api.oneledger.me` is added to this Vercel project (Domains → Production).
// It serves the same Next app as the main domains, so scope the API proxy to
// that host only: a request to https://api.oneledger.me/v1/<path> is proxied
// (not redirected) to the Supabase Edge Function gateway
// <SUPABASE_URL>/functions/v1/<path>. This is the stable address paired
// devices are handed as `capture_url` (ONELEDGER_CAPTURE_BASE_URL =
// https://api.oneledger.me/v1); the Supabase project ref can change behind it
// without any device reconfiguration. See docs/device-pairing.md and ADR 0008.
//
// The Edge Functions run `verify_jwt = false`, so the proxy just forwards the
// device's own headers (x-device-key / x-processor-secret) and body - no
// Supabase auth header is added or required.
//
// If neither env var is set at build time the rewrite is simply omitted
// (the app still builds); `api.oneledger.me/v1/*` would then 404 until a
// build runs with the env present.
const SUPABASE_ORIGIN = (
  process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""
).replace(/\/+$/, "");

const API_HOST = "api.oneledger.me";

// Baseline response headers for every route. Framing stays same-origin (not
// DENY) because the bill preview embeds its own PDF with <object>, and there is
// deliberately no script/object CSP here: that needs per-request nonces and its
// own test pass. Camera stays available to this origin for Scan to Pay.
const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'self'; base-uri 'self'" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Strict-Transport-Security", value: "max-age=63072000" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  // Native and web consume the same catalog in marketing/src/data/plans.ts.
  turbopack: { root: path.resolve(__dirname, "..") },
  outputFileTracingRoot: path.resolve(__dirname, ".."),
  // Loaded by Node at run time, not bundled: the patched unzipper it pulls in
  // (package.json overrides) mentions an optional AWS package we don't install,
  // which the bundler would try, and fail, to resolve.
  serverExternalPackages: ["exceljs"],
  // Advertisers upload banners of up to 2 MB through a server action (default 1 MB).
  experimental: { serverActions: { bodySizeLimit: "3mb" } },
  // Payment-request links carry a secret token in the path: never cache the
  // page, never index it, and never send it as a Referer to another site.
  async headers() {
    return [
      // First, so the stricter per-route values below win for the same key.
      { source: "/:path*", headers: SECURITY_HEADERS },
      {
        source: "/join/:code",
        headers: [
          { key: "Cache-Control", value: "no-store, max-age=0" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
      {
        source: "/r/:token",
        headers: [
          { key: "Cache-Control", value: "no-store, max-age=0" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
      {
        // An advertiser's submission link carries its secret in the path too.
        // same-origin: "no-referrer" would send Origin: null and Next would
        // then refuse the page's own form posts.
        source: "/advertiser/:path*",
        headers: [
          { key: "Cache-Control", value: "no-store, max-age=0" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Referrer-Policy", value: "same-origin" },
        ],
      },
    ];
  },
  async rewrites() {
    if (!SUPABASE_ORIGIN) return [];
    return [
      {
        source: "/v1/:path*",
        has: [{ type: "host", value: API_HOST }],
        destination: `${SUPABASE_ORIGIN}/functions/v1/:path*`,
      },
    ];
  },
};

// Readable error reports need the build's source maps. They are uploaded, then deleted
// from the build, only where all three settings exist; otherwise the build is unchanged.
const { SENTRY_ORG, SENTRY_PROJECT_WEB, SENTRY_AUTH_TOKEN } = process.env;

export default SENTRY_ORG && SENTRY_PROJECT_WEB && SENTRY_AUTH_TOKEN
  ? withSentryConfig(nextConfig, {
    org: SENTRY_ORG,
    project: SENTRY_PROJECT_WEB,
    authToken: SENTRY_AUTH_TOKEN,
    silent: true,
    telemetry: false,
    sourcemaps: { delete: true },
  })
  : nextConfig;
