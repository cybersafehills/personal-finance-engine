// The returning-user welcome: in-memory presentation state, nothing more. Only
// a successful explicit sign-in arms it. Restored sessions, token refreshes,
// unlocking and returning from the background never do (and a restart clears
// it, because it lives only in memory). It decides no routing and no access.

export type GreetingState = "idle" | "pending" | "showing";

let state: GreetingState = "idle";
const listeners = new Set<() => void>();

function set(next: GreetingState) {
  if (next === state) return;
  state = next;
  listeners.forEach((listener) => listener());
}

export const getGreeting = (): GreetingState => state;
export function subscribeGreeting(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Called by the sign-in action only. */
export const armGreeting = () => set("pending");
/** Home takes it, at most once per sign-in. */
export function claimGreeting() {
  if (state === "pending") set("showing");
}
/** Dismissed, navigated away, superseded, or signed out. */
export const endGreeting = () => set("idle");

/** Screens on the way to the first signed-in screen. */
const ON_THE_WAY = new Set(["/", "/sign-in", "/mfa"]);

/** Any other first screen (a deep link, a push tap) means no greeting. */
export function noteScreen(pathname: string) {
  if (!ON_THE_WAY.has(pathname)) endGreeting();
}
