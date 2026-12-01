"use client";
import { inject, track } from "@vercel/analytics";

let initialized = false;
const routes = new Set(["/signup", "/verify-email", "/auth/confirm", "/onboarding", "/onboarding/profile", "/onboarding/preferences", "/onboarding/intent", "/onboarding/review"]);
export function prepareConversions(): boolean {
  if (process.env.NEXT_PUBLIC_CONVERSION_ANALYTICS_ENABLED !== "true" || navigator.doNotTrack === "1") return false;
  try {
    if (!initialized) {
      inject({ disableAutoTrack: true, beforeSend: payload => {
        const url = new URL(payload.url);
        if (!routes.has(url.pathname)) return null;
        url.search = ""; url.hash = "";
        return { ...payload, url: url.toString() };
      }});
      initialized = true;
    }
    return true;
  } catch { return false; }
}
export function conversion(event: "registration_accepted" | "onboarding_completed"): boolean {
  if (!prepareConversions()) return false;
  try { track(event); return true; } catch { return false; }
}
