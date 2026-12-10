/** The sign-in screens that fill the window and carry their own layout. */
export const AUTH_STAGE_ROUTES: ReadonlySet<string> = new Set([
  "/login",
  "/signup",
  "/verify-email",
  "/auth/mfa",
  "/auth/reset-password",
  "/auth/reset-password/confirm",
]);
