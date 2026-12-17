import { useEffect } from "react";

import { useLock } from "./LockProvider";

/**
 * Lifts the lock while nobody is signed in: there is nothing behind it, and the only way on is
 * a password or an emailed code. Left on, it met the new session first and asked for Face ID
 * before the sign-in could lift it.
 *
 * `signedOut` must mean known to be signed out. A saved session that failed to restore can still
 * come back with Retry and no password, so that one stays locked.
 */
export function useLockOnlyWhenSignedIn(signedOut: boolean) {
  const { loading, startupError, locked, releaseAfterSignIn } = useLock();
  const lift = signedOut && !loading && !startupError && locked;
  useEffect(() => {
    if (lift) releaseAfterSignIn();
  }, [lift, releaseAfterSignIn]);
}
