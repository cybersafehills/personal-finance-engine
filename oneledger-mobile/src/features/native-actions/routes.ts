import { referralCodeFrom } from "../../../../web/shared/referrals";

// External actions navigate only. No amount, destination, token or workspace
// supplied by a shortcut can initiate or confirm a financial operation.

export const NATIVE_ACTIONS = {
  wallets: "/wallets",
  pay: "/pay-sheet",
  "send-money": "/pay-new",
  "request-money": "/request-new",
  scan: "/scan",
  "record-expense": "/add-transaction",
  "record-income": "/add-transaction?entry=income",
  transactions: "/(tabs)/transactions",
  services: "/ussd",
  airtime: "/ussd?category=airtime_data",
  // App Experience: open Pay (Express's start screen) or the dashboard explicitly,
  // whatever the saved experience. "?open=home" only marks the request as explicit.
  express: "/pay",
  dashboard: "/?open=home",
  utilities: "/ussd?category=utilities",
} as const;

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const DETAIL = new RegExp(`^/(transaction|wallet|request|person)/${UUID}$`, "i");
/** Every plain screen a link may open. Exported so the tests cover each one. */
export const SIMPLE = new Set(["/", "/sign-in", "/mfa", "/wallets", "/pay-sheet", "/pay-new", "/request-new", "/scan", "/add-transaction", "/transactions", "/requests", "/referrals", "/ussd", "/notifications", "/shortcuts", "/capture", "/pay"]);

export function nativeActionPath(raw: string): string {
  try {
    if (raw.length > 2048 || /[\\\u0000-\u0020\u007f]/.test(raw)) return "/";
    const internal = raw.startsWith("/") && !raw.startsWith("//");
    const url = new URL(raw, "oneledger://app");
    if (url.protocol !== "oneledger:" || url.username || url.password || url.port || url.hash) return "/";
    // oneledger://actions/pay and oneledger:///actions/pay are equivalent.
    const path = internal || url.hostname === "app" || !url.hostname
      ? url.pathname : `/${url.hostname}${url.pathname}`;
    if (path.startsWith("/actions/")) {
      if (url.search) return "/";
      const action = path.slice(9);
      return Object.hasOwn(NATIVE_ACTIONS, action)
        ? NATIVE_ACTIONS[action as keyof typeof NATIVE_ACTIONS] : "/";
    }
    if (path === "/pair") {
      const code = url.searchParams.get("c");
      return code && /^olp_[A-Za-z0-9]{4}[A-Za-z0-9_-]{16,196}$/.test(code) && [...url.searchParams.keys()].length === 1
        ? `/pair?c=${encodeURIComponent(code)}` : "/";
    }
    // An invitation fills in the code; the person still has to press Use code.
    if (path === "/referrals" && url.searchParams.has("code")) {
      const code = referralCodeFrom(url.searchParams.get("code") ?? "");
      return code ? `/referrals?code=${code}` : path;
    }
    // Existing detail links keep only the resource ID; the destination screen
    // fetches it under RLS. Other query parameters are discarded.
    // Design previews have no button in the app: development builds open them by link.
    if ((path === "/journey-preview" || path === "/partner-preview") && __DEV__) return path;
    if (DETAIL.test(path) || SIMPLE.has(path)) return path;
    return "/";
  } catch {
    return "/";
  }
}

// Hold only a validated navigation target in memory while signed out or doing
// MFA. Never persist an external payload or execute a shortcut in the background.
let pendingAction: string | null = null;
// Whether an explicit destination (link, shortcut, widget, notification) has
// arrived in this app process. It outlives the pending target, so the App
// Experience launch never overrides it even after the target was opened.
let explicitNavigation = false;
export const explicitNavigationReceived = () => explicitNavigation;
export function markExplicitNavigation(): void {
  explicitNavigation = true;
}
const actionListeners = new Set<() => void>();
export const pendingNativeAction = () => pendingAction;
export function subscribeNativeActions(listener: () => void): () => void {
  actionListeners.add(listener);
  return () => { actionListeners.delete(listener); };
}
export function receiveNativeAction(raw: string): string {
  const target = nativeActionPath(raw);
  pendingAction = target !== "/" && target !== "/sign-in" && target !== "/mfa" && target !== "/journey-preview" ? target : null;
  if (pendingAction) explicitNavigation = true;
  actionListeners.forEach(listener => listener());
  return target;
}
export function takePendingNativeAction(): string | null {
  const target = pendingAction;
  pendingAction = null;
  actionListeners.forEach(listener => listener());
  return target;
}
