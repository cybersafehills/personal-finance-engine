import { verifiedStoreUrl } from "./data/store-links";
const trim = (v: string) => v.replace(/\/+$/, "");
export const APP_URL = trim(import.meta.env.PUBLIC_APP_URL || "https://app.oneledger.me");
export const SITE_URL = trim(import.meta.env.PUBLIC_SITE_URL || "https://www.oneledger.me");
export const SIGNUP_URL = `${APP_URL}/signup`;
export const LOGIN_URL = `${APP_URL}/login`;
// Existing, live in the app (web/app/legal/privacy). It covers the mobile app only.
export const PRIVACY_URL = `${APP_URL}/legal/privacy`;

// Empty until publication. Invalid or generic store links fail the build.
export const IOS_STORE_URL = verifiedStoreUrl(import.meta.env.PUBLIC_IOS_APP_STORE_URL, "ios");
export const ANDROID_STORE_URL = verifiedStoreUrl(import.meta.env.PUBLIC_ANDROID_PLAY_STORE_URL, "android");
// Keep in step with web/shared/company.ts.
export const COMPANY_NAME = "CyberSafeHills & Partners Ltd";
