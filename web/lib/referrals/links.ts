// Referral codes are random capabilities, never email addresses or user IDs.
export const REFERRAL_CODE = /^[0-9a-f]{32}$/;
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
