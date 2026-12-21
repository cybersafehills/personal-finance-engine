import { NextRequest, NextResponse } from "next/server";

import { corsHeadersFor, isMobileApiEnabled } from "../../../../lib/mobile-api";
import { appVersionPolicy, parseMobilePlatform } from "../../../../lib/mobile-app-version";

// GET /api/mobile/app-version?platform=ios|android - the oldest build that may
// keep running and the newest one published, so the app can ask the person to
// update (oneledger-mobile/src/features/app-update). Public on purpose: the
// prompt must also reach someone who is signed out. It returns build numbers and
// a store link only, nothing about any account. Dark (404) unless
// MOBILE_API_ENABLED === "true". The policy comes from MOBILE_<IOS|ANDROID>_*
// variables (lib/mobile-app-version.ts); unset means no prompt.

const METHODS = "GET, OPTIONS";

function cors(request: NextRequest) {
  return corsHeadersFor(request.headers.get("origin"), process.env.MOBILE_API_CORS_ORIGINS, METHODS);
}

export function OPTIONS(request: NextRequest) {
  if (!isMobileApiEnabled(process.env.MOBILE_API_ENABLED)) {
    return new NextResponse(null, { status: 404 });
  }
  return new NextResponse(null, { status: 204, headers: cors(request) });
}

export function GET(request: NextRequest) {
  if (!isMobileApiEnabled(process.env.MOBILE_API_ENABLED)) {
    return NextResponse.json({ ok: false, error: "not_found" }, { status: 404, headers: { "cache-control": "no-store" } });
  }
  const platform = parseMobilePlatform(request.nextUrl.searchParams.get("platform"));
  if (!platform) {
    return NextResponse.json(
      { ok: false, error: "invalid_request" },
      { status: 400, headers: { "cache-control": "no-store", ...cors(request) } },
    );
  }
  // The same answer for everyone, so a short shared cache keeps launches cheap.
  return NextResponse.json(
    { ok: true, ...appVersionPolicy(platform, process.env) },
    { status: 200, headers: { "cache-control": "public, max-age=300", ...cors(request) } },
  );
}
