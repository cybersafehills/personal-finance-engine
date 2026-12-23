// The sign-up rules, the same as the web's (web/lib/registration.ts), so a password or
// email is accepted or refused the same way in the app and in the browser. The words are
// read in the current language each time (src/i18n/messages).
import { getMessages } from "@/i18n";

/** Digits the code screen is drawn for. `otp_length` in supabase/config.toml. */
export const SIGNUP_CODE_LENGTH = 6;
/**
 * The longest code accepted. The hosted project's own setting decides how many digits are
 * emailed, and it may still be 8, so 6 to 8 all work and nobody has to change it on the day.
 * Six digits may therefore be only part of a code: never send it before the person asks.
 */
export const SIGNUP_CODE_MAX = 8;
export const isSignupCode = (code: string): boolean => code.length >= SIGNUP_CODE_LENGTH && code.length <= SIGNUP_CODE_MAX;
/** How many boxes to draw: six, and more only once a longer code is being typed. */
export const signupCodeBoxes = (code: string): number => Math.max(SIGNUP_CODE_LENGTH, code.length);
/** Seconds before another code can be asked for: matches the server's `max_frequency` of one minute. */
export const RESEND_COOLDOWN_SECONDS = 60;

export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 256;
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

/** The digits of what was typed or pasted, cut to the longest code. */
/** Digits only, cut to length here: the fields allow a few more characters so a pasted "1234 5678" or "1234-5678" keeps every digit. */
export const cleanCode = (text: string): string => text.replace(/\D/g, "").slice(0, SIGNUP_CODE_MAX);

/** An authenticator code: digits only, at most six, so a pasted "123 456" or a repeated autofill stays one code. */
export const mfaDigits = (text: string): string => text.replace(/\D/g, "").slice(0, 6);

/** A message when the second password differs from the first, once both are typed; otherwise null. */
export function confirmPasswordError(password: string, confirm: string): string | null {
  return password && confirm && password !== confirm ? getMessages().registration.passwordsDiffer : null;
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
