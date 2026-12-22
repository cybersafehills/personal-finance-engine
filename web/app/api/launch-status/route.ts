import { type NextRequest, NextResponse } from "next/server";
import { isLaunched } from "../../../lib/launch-state";

// Public: {"launched": boolean}. The marketing site asks on page load and,
// once launched, swaps "Get early access" for "Get started". Says nothing
// else. Excluded from proxy.ts. A failed read answers false (still holding).
export const dynamic = "force-dynamic";

const ALLOWED_ORIGINS = new Set(["https://www.oneledger.me", "https://oneledger.me"]);

function headers(request: NextRequest): Record<string, string> {
  const h: Record<string, string> = {
    "cache-control": "public, max-age=0, s-maxage=30, stale-while-revalidate=30",
    vary: "Origin",
  };
  const origin = request.headers.get("origin");
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    h["access-control-allow-origin"] = origin;
    h["access-control-allow-methods"] = "GET, OPTIONS";
  }
  return h;
}

export async function GET(request: NextRequest) {
  return NextResponse.json({ launched: await isLaunched() }, { headers: headers(request) });
}

export function OPTIONS(request: NextRequest) {
  return new NextResponse(null, { status: 204, headers: headers(request) });
}
