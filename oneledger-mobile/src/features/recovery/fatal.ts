// Errors outside React's drawing (a timer, a message from the phone) never reach an error
// boundary: in a store build iOS closes the app. Once the app has opened, they show the
// recovery page instead. Development keeps React Native's own red error page.

type Listener = (error: Error) => void;
let listener: Listener | null = null;
let opened = false;

export function installFatalRecovery(development = __DEV__): void {
  if (development) return;
  const previous = ErrorUtils.getGlobalHandler();
  ErrorUtils.setGlobalHandler((error: unknown, isFatal?: boolean) => {
    // Too early to draw anything: let the phone close and report the app as before.
    if (!isFatal || !opened) return previous(error, isFatal);
    try { previous(error, false); } catch { /* Logging must not stop the recovery page. */ }
    // Without a listener the recovery page is already up.
    listener?.(error instanceof Error ? error : new Error("Unknown error"));
  });
}

export function listenForFatal(next: Listener): () => void {
  listener = next;
  opened = true;
  return () => { if (listener === next) listener = null; };
}

export function resetFatalForTests(): void {
  listener = null;
  opened = false;
}
