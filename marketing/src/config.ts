const trim = (v: string) => v.replace(/\/+$/, "");
export const APP_URL = trim(import.meta.env.PUBLIC_APP_URL || "https://app.oneledger.me");
export const SITE_URL = trim(import.meta.env.PUBLIC_SITE_URL || "https://www.oneledger.me");
export const SIGNUP_URL = `${APP_URL}/signup`;
export const LOGIN_URL = `${APP_URL}/login`;
// Existing, live in the app (web/app/legal/privacy). It covers the mobile app only.
export const PRIVACY_URL = `${APP_URL}/legal/privacy`;
