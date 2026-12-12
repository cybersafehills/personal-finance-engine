// External actions navigate only. No amount, destination, token or workspace
// supplied by a shortcut can initiate or confirm a financial operation.
export const NATIVE_ACTIONS = {
  insights: "/insights",
  budgets: "/budgets",
  goals: "/goals",
  bills: "/bills",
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
  utilities: "/ussd?category=utilities",
} as const;

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const DETAIL = new RegExp(`^/(transaction|wallet|request|person)/${UUID}$`, "i");
const SIMPLE = new Set(["/", "/sign-in", "/mfa", "/wallets", "/pay-sheet", "/pay-new", "/request-new", "/scan", "/add-transaction", "/transactions", "/requests", "/referrals", "/ussd", "/notifications", "/shortcuts", "/capture"]);

export function nativeActionPath(raw: string): string {
  try {
    if (/(?:^|\/)(?:\.|%2e){1,2}(?:\/|$)/i.test(raw)) return "/";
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
    // Existing detail links keep only the resource ID; the destination screen
    // fetches it under RLS. Other query parameters are discarded.
    if (DETAIL.test(path) || SIMPLE.has(path)) return path;
    return "/";
  } catch {
    return "/";
  }
}

// Hold only a validated navigation target in memory while signed out or doing
// MFA. Never persist an external payload or execute a shortcut in the background.
export function canDispatchAction(gate: {
  foreground: boolean;
  ready: boolean;
  expiresAt: number | undefined;
  mfaRequired: boolean;
  setupPending: boolean;
  locked: boolean;
  obscured: boolean;
  hasScope: boolean;
}): boolean {
  return gate.foreground && gate.ready && gate.hasScope &&
    typeof gate.expiresAt === "number" && Number.isFinite(gate.expiresAt) &&
    gate.expiresAt > Date.now() / 1000 && !gate.mfaRequired &&
    !gate.setupPending && !gate.locked && !gate.obscured;
}

const TTL = 120_000;
let pendingAction: { target: string; at: number } | null = null;
let last: { target: string; at: number } | null = null;
const actionListeners = new Set<() => void>();
export const pendingNativeAction = () => pendingAction;
function publish() {
  actionListeners.forEach(listener => listener());
}
export function subscribeNativeActions(listener: () => void): () => void {
  actionListeners.add(listener);
  return () => { actionListeners.delete(listener); };
}
export function clearNativeActions() {
  pendingAction = last = null;
  publish();
}
export function receiveNativeAction(raw: string): string {
  const target = nativeActionPath(raw);
  const at = Date.now();
  if (target === "/" || target === "/sign-in" || target === "/mfa") {
    clearNativeActions();
  } else if (!last || last.target !== target || at < last.at || at - last.at >= 1200) {
    // Never retain a pairing code in the debounce record.
    pendingAction = { target, at };
    last = target.startsWith("/pair?") ? null : pendingAction;
    publish();
  }
  return target;
}
export function takePendingNativeAction(): string | null {
  const item = pendingAction;
  if (!item) return null;
  pendingAction = null;
  publish();
  const age = Date.now() - item.at;
  return age >= 0 && age < TTL ? item.target : null;
}
