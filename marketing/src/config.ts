import { verifiedStoreUrl } from "./data/store-links";
const trim = (v: string) => v.replace(/\/+$/, "");
export const APP_URL = trim(import.meta.env.PUBLIC_APP_URL || "https://app.oneledger.me");
export const SITE_URL = trim(import.meta.env.PUBLIC_SITE_URL || "https://www.oneledger.me");
export const SIGNUP_URL = `${APP_URL}/signup`;
export const LOGIN_URL = `${APP_URL}/login`;
// Lives in the app (web/app/legal/privacy) and covers the website, web app and phone apps.
export const PRIVACY_URL = `${APP_URL}/legal/privacy`;

// Empty until publication. Invalid or generic store links fail the build.
export const IOS_STORE_URL = verifiedStoreUrl(import.meta.env.PUBLIC_IOS_APP_STORE_URL, "ios");
export const ANDROID_STORE_URL = verifiedStoreUrl(import.meta.env.PUBLIC_ANDROID_PLAY_STORE_URL, "android");

// Keep in step with web/shared/company.ts.
export const COMPANY_NAME = "CyberSafeHills & Partners Ltd";
export const CONTACT_EMAIL = "contact@cybersafehills.com";
export const PRIVACY_EMAIL = "privacy@cybersafehills.com";

// Off unless set at build time. Switch on only once POST /api/waitlist and its
// table are live, so an earlier publish never shows a form that cannot save.
export const WAITLIST_ENABLED = import.meta.env.PUBLIC_WAITLIST_ENABLED === "true";

// Off unless set at build time. While off, plan names, prices and limits are
// kept off the site (nav, home, /pricing, help answers) so a plan or price
// under review is never published. /pricing shows a short "coming soon" page.
export const PRICING_PUBLISHED = import.meta.env.PUBLIC_PRICING_ENABLED === "true";

// Where the site's sign-up buttons go. Before launch (waitlist on) they lead to
// early access, because new sign-ups are held until OneLedger opens.
export const START_URL = WAITLIST_ENABLED ? "/waitlist" : SIGNUP_URL;
export const START_LABEL = WAITLIST_ENABLED ? "Get early access" : "Get started";
export const START_ACCOUNT_LABEL = WAITLIST_ENABLED ? "Get early access" : "Create your account";

// Pre-launch countdown. One fixed instant (Kigali time), never "N days from
// now", so every visitor and every rebuild counts to the same moment.
export const LAUNCH_AT = "2027-01-01T00:00:00+02:00";
// The day the mobile apps reach the App Store and Google Play.
export const LAUNCH_DATE_LABEL = "1 January";
// Posted straight to the app (not through the /api rewrite), so the app sees the
// visitor's own address for rate limiting.
export const WAITLIST_URL = import.meta.env.PUBLIC_WAITLIST_URL || `${APP_URL}/api/waitlist`;

// Off unless set at build time. Switch on only once POST /api/partner-enquiries
// and its table are live, so an earlier publish never shows a form that cannot save.
export const ADVERTISE_ENABLED = import.meta.env.PUBLIC_ADVERTISE_ENABLED === "true";
export const ADVERTISE_URL = import.meta.env.PUBLIC_ADVERTISE_URL || `${APP_URL}/api/partner-enquiries`;
