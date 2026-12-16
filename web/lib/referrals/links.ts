// Referral codes are random capabilities, never email addresses or user IDs.
import { REFERRAL_CODE } from "../../shared/referrals.ts";
export { REFERRAL_CODE };
export function referralPath(code: string): string | null {
  return REFERRAL_CODE.test(code) ? `/join/${code}` : null;
}
export function referralUrl(origin: string, code: string): string | null {
  const path = referralPath(code);
  if (!path) return null;
  try {
    const u = new URL(origin);
    if (u.protocol !== "https:" || u.username || u.password || u.pathname !== "/" || u.search || u.hash) return null;
    return `${u.origin}${path}`;
  } catch { return null; }
}
