import { verifiedStoreUrl } from "./data/store-links";
const trim = (v: string) => v.replace(/\/+$/, "");
export const APP_URL = trim(import.meta.env.PUBLIC_APP_URL || "https://app.oneledger.me");
export const SITE_URL = trim(import.meta.env.PUBLIC_SITE_URL || "https://www.oneledger.me");
export const SIGNUP_URL = `${APP_URL}/signup`;
export const LOGIN_URL = `${APP_URL}/login`;
// Lives in the app (web/app/legal/privacy) and covers the website, web app and phone apps.
export const PRIVACY_URL = `${APP_URL}/legal/privacy`;
export const TERMS_URL = `${APP_URL}/legal/terms`;

// Empty until publication. Invalid or generic store links fail the build.
export const IOS_STORE_URL = verifiedStoreUrl(import.meta.env.PUBLIC_IOS_APP_STORE_URL, "ios");
export const ANDROID_STORE_URL = verifiedStoreUrl(import.meta.env.PUBLIC_ANDROID_PLAY_STORE_URL, "android");

// The Android app can open first. While only its store link is set, the site names
// Android and the web and says the iPhone app is coming soon. Setting the App Store link too
// brings back the wording for both phones.
export const ANDROID_FIRST = Boolean(ANDROID_STORE_URL) && !IOS_STORE_URL;
export const PLATFORMS = ANDROID_FIRST ? "Android and the web" : "iOS, Android and the web";
export const PHONE_APPS = ANDROID_FIRST ? "Android app" : "iOS & Android apps";
export const EARLY_ACCESS_LEAD = ANDROID_FIRST
  ? "Be invited to use OneLedger before it opens to everyone. The Android app comes first. The iPhone app is coming soon."
  : "Be invited to use OneLedger before it opens to everyone, when our iPhone and Android apps reach the App Store and Google Play.";

// Keep in step with web/shared/company.ts.
export const COMPANY_NAME = "CyberSafeHills & Partners Ltd";
export const CONTACT_EMAIL = "contact@cybersafehills.com";
export const PRIVACY_EMAIL = "privacy@cybersafehills.com";

// Off unless set at build time. Switch on only once POST /api/waitlist and its
// table are live, so an earlier publish never shows a form that cannot save.
export const WAITLIST_ENABLED = import.meta.env.PUBLIC_WAITLIST_ENABLED === "true";

// Off unless set at build time. While off, plan names, prices and limits are
// kept off the site (nav, home, /pricing, help answers). /pricing then says
// where a price is shown and answers subscription questions, with no figures.
export const PRICING_PUBLISHED = import.meta.env.PUBLIC_PRICING_ENABLED === "true";

// Where the site's sign-up buttons go. Before launch (waitlist on) they lead to
// early access, because new sign-ups are held until OneLedger opens. Every such
// link carries data-start, so scripts/launch.ts can point it at SIGNUP_URL once
// the app says someone has flipped the launch switch. There is no launch date.
export const START_URL = WAITLIST_ENABLED ? "/waitlist" : SIGNUP_URL;
export const START_LABEL = WAITLIST_ENABLED ? "Get early access" : "Get started";
export const START_ACCOUNT_LABEL = WAITLIST_ENABLED ? "Get early access" : "Create your account";

// Posted straight to the app (not through the /api rewrite), so the app sees the
// visitor's own address for rate limiting.
export const WAITLIST_URL = import.meta.env.PUBLIC_WAITLIST_URL || `${APP_URL}/api/waitlist`;

// Off unless set at build time. Switch on only once POST /api/partner-enquiries
// and its table are live, so an earlier publish never shows a form that cannot save.
export const ADVERTISE_ENABLED = import.meta.env.PUBLIC_ADVERTISE_ENABLED === "true";
export const ADVERTISE_URL = import.meta.env.PUBLIC_ADVERTISE_URL || `${APP_URL}/api/partner-enquiries`;
