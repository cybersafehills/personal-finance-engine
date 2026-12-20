// Phone verification is dark unless switched on AND able to send: an enabled
// flag with no secret or sender would only show people a form that fails.
export function isPhoneVerificationEnabled(): boolean {
  if (process.env.PHONE_VERIFICATION_ENABLED !== "true") return false;
  if (!process.env.PHONE_OTP_SECRET) return false;
  return !!process.env.PINDO_API_TOKEN || isLogTransport();
}

/** Local development only: the code is printed to the server log, not sent. */
export function isLogTransport(): boolean {
  return process.env.PHONE_SMS_TRANSPORT === "log" && process.env.NODE_ENV !== "production";
}
