// The sign-up rules, the same as the web's (web/lib/registration.ts), so a password or
// email is accepted or refused the same way in the app and in the browser. The words are
// read in the current language each time (src/i18n/messages).
import { getMessages } from "@/i18n";

/** Digits in the emailed sign-up code. Equals `otp_length` in supabase/config.toml and the hosted project. */
export const SIGNUP_CODE_LENGTH = 8;
/** Seconds before another code can be asked for: matches the server's `max_frequency` of one minute. */
export const RESEND_COOLDOWN_SECONDS = 60;

export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 256;
/** In English; screens show passwordRequirementHint(), in the current language. */
export const PASSWORD_REQUIREMENT_HINT = `At least ${MIN_PASSWORD_LENGTH} characters, including a letter and a number.`;
export const passwordRequirementHint = (): string => getMessages().signUp.passwordHint(MIN_PASSWORD_LENGTH);

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const normalizeEmail = (email: string): string => email.trim().toLowerCase();

/** A message for an unacceptable password, or null. */
export function passwordError(password: string): string | null {
  const m = getMessages().registration;
  if (password.length < MIN_PASSWORD_LENGTH) return m.passwordShort(MIN_PASSWORD_LENGTH);
  if (password.length > MAX_PASSWORD_LENGTH) return m.passwordLong(MAX_PASSWORD_LENGTH);
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) return m.passwordMix;
  return null;
}

export function validateRegistration(rawEmail: string, password: string): { email: string; emailError: string | null; passwordError: string | null } {
  const email = normalizeEmail(rawEmail);
  const emailError = !email || email.length > 254 || !EMAIL_PATTERN.test(email) ? getMessages().registration.invalidEmail : null;
  return { email, emailError, passwordError: passwordError(password) };
}

/** The words for a refusal from the server. */
export function registrationErrorMessage(message: string): string {
  const m = message.toLowerCase();
  const words = getMessages().registration;
  if (m.includes("rate") || m.includes("too many")) return words.tooMany;
  if (m.includes("password")) return words.stronger(MIN_PASSWORD_LENGTH);
  if (m.includes("email")) return words.invalidEmail;
  return words.createFailed;
}

/** The words for a refused sign-up code. The server gives one answer for a wrong code and an old one. */
export function codeErrorMessage(error: { code?: string; message: string }): string {
  const words = getMessages().registration;
  if (error.code === "otp_expired" || /expired|invalid/i.test(error.message)) return words.codeWrong;
  if (/rate|too many/i.test(error.message)) return words.tooMany;
  return words.codeFailed;
}

/** The digits of what was typed or pasted, cut to the code length. */
export const cleanCode = (text: string): string => text.replace(/\D/g, "").slice(0, SIGNUP_CODE_LENGTH);

/** An authenticator code: digits only, at most six, so a pasted "123 456" or a repeated autofill stays one code. */
export const mfaDigits = (text: string): string => text.replace(/\D/g, "").slice(0, 6);

/** A message when the second password differs from the first, once both are typed; otherwise null. */
export function confirmPasswordError(password: string, confirm: string): string | null {
  return password && confirm && password !== confirm ? "Passwords don't match." : null;
}

/** Enough typed to try creating the account: an email, a password and the same password again. */
export const registrationReady = (email: string, password: string, confirm: string): boolean =>
  email.trim().length > 0 && password.length > 0 && password === confirm;

/**
 * The confirmation after the first password changes: kept only while it still equals the new
 * password, otherwise emptied. So a password the person never typed (iOS's generated one,
 * cleared on screen without telling the app) cannot sit unseen in both fields.
 */
export const confirmAfterPasswordChange = (password: string, confirm: string): string => (confirm === password ? confirm : "");
