import "server-only";
import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { supabaseSession } from "../supabase-session-server";
import { mfaSatisfied, tokenAal } from "../mobile-api";
import { owesReenrollment } from "../auth/step-up";
import { mustStayOnLaunchingSoon } from "../launch-state";

export const uuid = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

// Vercel overwrites these headers at ingress. Other environments use a shared
// unknown bucket rather than trusting caller-controlled forwarding headers.
export function networkAddress(headers: Headers): string {
  const value = process.env.VERCEL === "1" ? headers.get("x-vercel-forwarded-for")?.trim() ?? "" : "";
  if (isIP(value) === 4) return value;
  if (isIP(value) !== 6) return "unknown";
  const [head, tail] = value.toLowerCase().split("::");
  const first = head ? head.split(":") : [];
  const last = tail ? tail.split(":") : [];
  const parts = tail === undefined ? first : [...first, ...Array(8 - first.length - last.length).fill("0"), ...last];
  if (parts.length !== 8 || parts.some((part) => !/^[0-9a-f]{1,4}$/.test(part))) return "unknown";
  return parts.slice(0, 4).map((part) => parseInt(part, 16).toString(16)).join(":") + "/64";
}

export function quotaKey(kind: "user" | "number" | "network", value: string): string {
  return createHmac("sha256", process.env.PHONE_RATE_LIMIT_SECRET!).update(`${kind}:${value}`).digest("hex");
}

export type PhoneActor = { id: string; recent: boolean; network: string };

export async function phoneActor(headers: Headers, bearer?: string): Promise<PhoneActor | null> {
  const db = await supabaseSession();
  const token = bearer ?? (await db.auth.getSession()).data.session?.access_token;
  if (!token) return null;
  const { data, error } = await db.auth.getUser(token);
  const user = data.user;
  if (error || !user || !mfaSatisfied(tokenAal(token), user.factors) ||
    owesReenrollment(token, user.app_metadata) || await mustStayOnLaunchingSoon(user.app_metadata)) return null;
  const { data: verified, error: claimsError } = await db.auth.getClaims(token);
  if (claimsError || verified?.claims.sub !== user.id) return null;
  const claims = verified.claims;
  const now = Date.now() / 1000;
  const methods = Array.isArray(claims.amr) ? claims.amr : [];
  const recent = uuid(claims.session_id) && methods.some((event) =>
    typeof event === "object" && event !== null && ["password", "oauth", "otp", "magiclink", "sso/saml"].includes(event.method) &&
    typeof event.timestamp === "number" && event.timestamp <= now && event.timestamp > now - 900) &&
    (!user.factors?.some((factor) => factor.status === "verified") || methods.some((event) =>
      typeof event === "object" && event !== null && ["totp", "mfa/totp", "mfa/phone", "mfa/webauthn"].includes(event.method) &&
      typeof event.timestamp === "number" && event.timestamp <= now && event.timestamp > now - 900));
  return { id: user.id, recent, network: networkAddress(headers) };
}
